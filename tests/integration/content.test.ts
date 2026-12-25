import type { Client } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { BUILT_PAGES, type FieldRule, PAGES } from "@/features/content/fields";
import { builtMenu } from "@/features/menus/menu";
import {
  fromAddress,
  hire,
  locationId,
  newAddress,
  newPerson,
  newVisitor,
  openDatabase,
  type Person,
  rest,
  rpc,
} from "./support";

let db: Client;
let london: string;
let paris: string;
const people: Record<string, Person> = {};
const token = (name: string) => people[name]?.token ?? "";
const errorsOf = (body: { details: string }) => JSON.parse(body.details).fieldErrors;

beforeAll(async () => {
  db = await openDatabase();
  london = await locationId(db, "london");
  paris = await locationId(db, "paris");
  for (const role of ["owner", "manager", "content", "kitchen"]) {
    people[role] = await newPerson(role);
    await hire(db, people[role], role, "london");
  }
  people.stranger = await newPerson("stranger");
});
afterAll(() => db.end());

/* eslint-disable @typescript-eslint/no-explicit-any -- raw replies are asserted, not used */
const list = async (location = london, who = token("owner")): Promise<any[]> =>
  (await rpc("list_documents", who, { p_location_id: location })).body;
const find = async (key: string, location = london, who = token("owner")): Promise<string> =>
  (await list(location, who)).find((row) => row.key === key).document_id;
const get = async (id: string, who = token("owner")): Promise<any> =>
  (await rpc("get_document", who, { p_document_id: id })).body[0];
const save = (id: string, version: number, content: unknown, who = token("owner")) =>
  rpc("save_document", who, { p_document_id: id, p_version: version, p_content: content });
const publish = (id: string, version: number, who = token("owner")) =>
  rpc("publish_document", who, { p_document_id: id, p_version: version });
const publicMenu = async (slug: string): Promise<any> =>
  (await rest(`public_documents?kind=eq.menu&location_slug=eq.${slug}`, null)).body[0];
const publicPage = async (key: string): Promise<any> =>
  (await rest(`public_documents?kind=eq.page&key=eq.${key}`, null)).body[0];
const dish = (overrides: Record<string, unknown> = {}) => ({
  id: null,
  code: "S90",
  name: "Test plate",
  description: "Leaves",
  price: 1250,
  diet: null,
  allergens: [],
  allergensVerified: false,
  photo: null,
  choices: [],
  ...overrides,
});

describe("draft, publish and restore", () => {
  test("guests see a change only after it is published, and restoring brings the old menu back", async () => {
    const id = await find("menu");
    const before = await publicMenu("london");
    expect(before.currency).toBe("GBP");
    const start = await get(id);
    const content = structuredClone(start.content);
    content.sections[0].items[0].price = 1755;
    content.sections[0].items.push(dish());
    expect((await save(id, start.version, content, token("content"))).status).toBe(204);
    expect(await publicMenu("london")).toEqual(before);

    const draft = await get(id);
    expect(draft.changed).toBe(true);
    const added = draft.content.sections[0].items.at(-1);
    expect(added.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await publish(id, draft.version, token("content"))).body).toBe(before.number + 1);
    const after = await publicMenu("london");
    expect(after.content.sections[0].items[0].price).toBe(1755);
    // The price a server will charge comes from this row, never from a browser.
    const priced = "select name, price_minor, on_menu from app.menu_items where id = $1";
    expect((await db.query(priced, [added.id])).rows[0]).toEqual({
      name: "Test plate",
      price_minor: 1250,
      on_menu: true,
    });

    const published = await get(id);
    expect(published.changed).toBe(false);
    expect(published.history[0]).toMatchObject({ number: before.number + 1, by: "Test content" });
    const restored = await rpc("restore_document", token("manager"), {
      p_document_id: id,
      p_version: published.version,
      p_number: before.number,
    });
    expect(restored.body).toBe(before.number + 2);
    expect((await publicMenu("london")).content).toEqual(before.content);
    // The dish left the menu but its row stays for old orders.
    expect((await db.query(priced, [added.id])).rows[0].on_menu).toBe(false);
    // Versions already shown to guests cannot be rewritten, even by the database owner.
    await expect(
      db.query("update app.document_versions set content = '{}' where document_id = $1", [id]),
    ).rejects.toThrow(/cannot be changed/);
    const { rows } = await db.query(
      "select action from app.audit_events where resource_id = $1 order by id",
      [id],
    );
    expect(rows.slice(-3).map((row) => row.action)).toEqual([
      "content.draft_saved",
      "content.published",
      "content.restored",
    ]);
  });

  test("two editors cannot overwrite each other", async () => {
    const id = await find("contact");
    const { version, content } = await get(id);
    const replies = await Promise.all([
      save(id, version, { ...content, title: "First" }),
      save(id, version, { ...content, title: "Second" }, token("manager")),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 409]);
    const now = await get(id);
    expect((await save(id, now.version, content)).status).toBe(204);
  });

  test("a menu without dishes or prices cannot be published", async () => {
    const id = await find("menu", paris, token("owner"));
    const start = await get(id);
    const content = structuredClone(start.content);
    content.sections[0].items[0].price = null;
    await save(id, start.version, content);
    const draft = await get(id);
    expect(draft.problems).toEqual(["prices"]);
    expect((await publish(id, draft.version)).body.code).toBe("not_ready");
    await save(id, draft.version, { sections: [] });
    expect((await get(id)).problems).toEqual(["empty"]);
    await save(id, draft.version + 1, start.content);
  });
});

describe("who may do what", () => {
  test("only content roles edit, and only at their own restaurant", async () => {
    const id = await find("menu");
    const parisMenu = await find("menu", paris);
    const page = await find("home");
    const { version, content } = await get(id);
    for (const [who, target, status] of [
      ["kitchen", id, 403],
      ["kitchen", page, 403],
      ["content", parisMenu, 404],
      ["manager", parisMenu, 404],
      ["stranger", id, 404],
      ["stranger", page, 404],
    ] as const) {
      expect((await save(target, version, content, token(who))).status).toBe(status);
      expect((await publish(target, version, token(who))).status).toBe(status);
    }
    expect((await save(id, version, content, "")).status).toBe(401);
    expect((await get(id, token("kitchen"))).version).toBe(version);
    expect((await rest("documents", token("owner"))).status).toBe(404);
  });

  test("guests cannot read drafts, older versions or an unpublished restaurant's menu", async () => {
    const { rows } = await db
      .query(
        `begin; set local role anon; select count(*)::int as n from app.document_versions v
       join app.documents d on d.id = v.document_id where v.number <> d.published_number; rollback;`,
      )
      .then((r) => (r as unknown as { rows: { n: number }[] }[])[2] as { rows: { n: number }[] });
    expect(rows[0]?.n).toBe(0);
    await expect(
      db
        .query("begin; set local role anon; select draft from app.documents")
        .finally(() => db.query("rollback")),
    ).rejects.toThrow(/permission denied/);
    await db.query("update app.locations set published = false where id = $1", [paris]);
    expect(await publicMenu("paris")).toBeUndefined();
    await db.query("update app.locations set published = true where id = $1", [paris]);
    expect((await publicMenu("paris")).currency).toBe("EUR");
  });

  test("a demo has its own menus, dishes and pages", async () => {
    const visitor = await newVisitor();
    expect((await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()))).status).toBe(
      200,
    );
    const branch = (await rpc("my_access", visitor.token)).body.find(
      (b: any) => b.slug === "london",
    );
    const id = await find("menu", branch.location_id, visitor.token);
    const mine = await get(id, visitor.token);
    const real = await publicMenu("london");
    expect(mine.content.sections[0].items[0].name).toBe(real.content.sections[0].items[0].name);
    expect(mine.content.sections[0].items[0].id).not.toBe(real.content.sections[0].items[0].id);
    expect(mine.sold_out).toHaveLength(1);
    mine.content.sections[0].items[0].name = "Demo beetroot";
    await save(id, mine.version, mine.content, visitor.token);
    expect((await publish(id, mine.version + 1, visitor.token)).status).toBe(200);
    expect((await publicMenu("london")).content).toEqual(real.content);
    // Nobody can bring in a dish of another restaurant.
    mine.content.sections[0].items[0].id = real.content.sections[0].items[0].id;
    expect((await save(id, mine.version + 2, mine.content, visitor.token)).status).toBe(400);
    expect((await rpc("reset_demo", visitor.token)).status).toBe(204);
    const again = (await rpc("my_access", visitor.token)).body.find(
      (b: any) => b.slug === "london",
    );
    const fresh = await get(await find("menu", again.location_id, visitor.token), visitor.token);
    expect(fresh.content.sections[0].items[0].name).toBe("Ember-roasted beetroot");
    expect((await rpc("end_demo", visitor.token)).status).toBe(204);
  });
});

describe("what a menu or page may hold", () => {
  test("the website editor and the database list the same fields", async () => {
    const { rows } = await db.query(
      "select page, field, kind, required from private.page_fields order by page, field",
    );
    const mine = Object.entries(PAGES).flatMap(([page, { fields }]) =>
      Object.entries<FieldRule>(fields).map(([field, rule]) => ({
        page,
        field,
        kind: rule.kind,
        required: !rule.optional,
      })),
    );
    const key = (row: { page: string; field: string }) => `${row.page} ${row.field}`;
    const sorted = (list: typeof mine) => [...list].sort((a, b) => (key(a) < key(b) ? -1 : 1));
    expect(sorted(rows)).toEqual(sorted(mine));
  });

  test("the seed is up to date with the content the site is built from", async () => {
    const home = await publicPage("home");
    expect(home.content).toEqual(BUILT_PAGES.home);
    const paris = await publicMenu("paris");
    expect(
      paris.content.sections.flatMap((s: any) => s.items.map((i: any) => [i.code, i.price])),
    ).toEqual(builtMenu("paris")?.sections.flatMap((s) => s.items.map((i) => [i.code, i.price])));
  });

  test("prices, allergens, codes and choices are checked", async () => {
    const id = await find("menu");
    const { version, content } = await get(id);
    const tryDish = async (overrides: Record<string, unknown>) => {
      const next = structuredClone(content);
      next.sections[0].items = [dish(overrides)];
      const reply = await save(id, version, next);
      expect(reply.status).toBe(400);
      return Object.keys(errorsOf(reply.body)).map((key) => key.replace("sections.0.items.0.", ""));
    };
    for (const price of [0, -5, 12.5, "12", 1e9])
      expect(await tryDish({ price })).toEqual(["price"]);
    expect(await tryDish({ name: "" })).toEqual(["name"]);
    expect(await tryDish({ name: "Two\nlines" })).toEqual(["name"]);
    // The later of two equal codes is the one reported.
    expect(await tryDish({ code: "F01" })).toEqual(["sections.1.items.0.code"]);
    expect(await tryDish({ code: "x" })).toEqual(["code"]);
    expect(await tryDish({ allergens: ["dust"] })).toEqual(["allergens"]);
    expect(await tryDish({ allergensVerified: null })).toEqual(["allergens"]);
    expect(await tryDish({ diet: "vegan", allergens: ["milk"] })).toEqual(["allergens"]);
    expect(await tryDish({ diet: "keto" })).toEqual(["diet"]);
    expect(await tryDish({ photo: "https://example.invalid/x.jpg" })).toEqual(["photo"]);
    const choice = {
      name: "Side",
      min: 0,
      max: 1,
      options: [{ id: null, name: "Leeks", price: 200 }],
    };
    expect(await tryDish({ choices: [{ ...choice, min: 2 }] })).toEqual(["choices"]);
    expect(await tryDish({ choices: [{ ...choice, max: 3 }] })).toEqual(["choices"]);
    expect(
      await tryDish({ choices: [{ ...choice, options: [{ name: "X", price: -1 }] }] }),
    ).toEqual(["choices"]);
    for (const broken of [null, [], {}, { sections: [1] }, { sections: [{ items: [1] }] }]) {
      expect((await save(id, version, broken)).status).toBe(400);
    }
  });

  test("unknown fields are dropped and markup stays plain text", async () => {
    const id = await find("contact");
    const { version, content } = await get(id);
    const text = '<img src=x onerror="alert(1)">';
    const saved = await save(id, version, {
      ...content,
      title: text,
      html: "<b>x</b>",
      role: "owner",
    });
    expect(saved.status).toBe(204);
    const next = await get(id);
    expect(next.content).toEqual({ ...content, title: text });
    expect(
      errorsOf((await save(id, next.version, { ...content, title: "x".repeat(161) })).body),
    ).toHaveProperty("title");
    expect(
      errorsOf((await save(id, next.version, { ...content, questions: [] })).body),
    ).toHaveProperty("questions");
    expect((await save(id, next.version, content)).status).toBe(204);
  });

  test("a copied menu keeps no prices from another currency", async () => {
    const amsterdam = await locationId(db, "amsterdam");
    const [from, to, near] = [
      await find("menu"),
      await find("menu", amsterdam),
      await find("menu", paris),
    ];
    const start = await get(to);
    const copy = (source: string, version: number, who = token("owner")) =>
      rpc("copy_menu", who, { p_document_id: to, p_version: version, p_from_document_id: source });
    expect((await copy(from, start.version, token("manager"))).status).toBe(404);
    expect((await copy(from, start.version)).status).toBe(204);
    const pounds = await get(to);
    expect(pounds.problems).toEqual(["prices"]);
    expect((await copy(near, start.version + 1)).status).toBe(204);
    const euros = await get(to);
    expect(euros.problems).toEqual([]);
    const original = await get(near);
    expect(euros.content.sections[0].items[0].price).toBe(
      original.content.sections[0].items[0].price,
    );
    expect(euros.content.sections[0].items[0].id).not.toBe(
      original.content.sections[0].items[0].id,
    );
    await save(to, start.version + 2, start.content);
  });

  test("sold out applies at once, without publishing", async () => {
    const menu = await publicMenu("london");
    const item = menu.content.sections[0].items[0].id;
    const set = (value: boolean, who: string, location = london) =>
      rpc("set_sold_out", token(who), {
        p_location_id: location,
        p_item_id: item,
        p_sold_out: value,
      });
    expect((await set(true, "kitchen")).status).toBe(403);
    expect((await set(true, "owner", paris)).status).toBe(404);
    expect((await set(true, "content")).status).toBe(204);
    const now = await publicMenu("london");
    expect(now.sold_out).toContain(item);
    expect(now.number).toBe(menu.number);
    expect((await set(false, "content")).status).toBe(204);
  });
});

describe("photographs", () => {
  const jpeg = (width = 800, height = 600) =>
    sharp({ create: { width, height, channels: 3, background: "#7a4a2a" } })
      .jpeg()
      .toBuffer();
  const upload = (file: Buffer | string, who = "content", extra: Record<string, unknown> = {}) =>
    rpc("upload_photo", token(who), {
      p_location_id: london,
      p_alt: "A brown test square",
      p_rights_note: "Made for this test",
      p_file: typeof file === "string" ? file : file.toString("base64"),
      ...extra,
    });

  test("an upload is hidden until an owner approves it", async () => {
    const file = await jpeg();
    const { status, body: id } = await upload(file);
    expect(status).toBe(200);
    expect((await rpc("get_photo", null, { p_photo_id: id })).body).toEqual([]);
    expect((await rpc("get_photo", token("kitchen"), { p_photo_id: id })).body[0].file).toBe(
      file.toString("base64"),
    );
    const set = (who: string, to: string) =>
      rpc("set_photo_status", token(who), { p_location_id: london, p_photo_id: id, p_status: to });
    const page = await find("private-dining");
    const { version, content } = await get(page);
    expect((await save(page, version, { ...content, headerPhoto: id })).status).toBe(400);
    expect((await set("content", "approved")).status).toBe(403);
    expect((await set("owner", "approved")).status).toBe(204);
    expect((await rpc("get_photo", null, { p_photo_id: id })).body[0].alt).toBe(
      "A brown test square",
    );

    // While guests can see it, it cannot be withdrawn. Afterwards the old version stays unusable.
    expect((await save(page, version, { ...content, headerPhoto: id })).status).toBe(204);
    const number = (await publish(page, version + 1)).body;
    expect((await publicPage("private-dining")).content.headerPhoto).toBe(id);
    expect((await set("owner", "withdrawn")).status).toBe(409);
    // A demo started now must still work, without the upload.
    const visitor = await newVisitor();
    expect((await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()))).status).toBe(
      200,
    );
    await rpc("end_demo", visitor.token);
    await save(page, version + 2, content);
    await publish(page, version + 3);
    expect((await set("owner", "withdrawn")).status).toBe(204);
    expect((await rpc("get_photo", null, { p_photo_id: id })).body).toEqual([]);
    const restore = { p_document_id: page, p_version: version + 4, p_number: number };
    expect((await rpc("restore_document", token("owner"), restore)).body.code).toBe("not_allowed");
  });

  test("anything but a plain JPEG of a sensible size is refused", async () => {
    const good = await jpeg();
    const image = sharp({ create: { width: 800, height: 600, channels: 3, background: "#fff" } });
    const cases = {
      png: await image.clone().png().toBuffer(),
      webp: await image.clone().webp().toBuffer(),
      svg: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script>${" ".repeat(300)}</svg>`,
      ),
      html: Buffer.from(`<html>${" ".repeat(400)}</html>`),
      disguised: Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        Buffer.from(`<script>${" ".repeat(400)}`),
        Buffer.from([0xff, 0xd9]),
      ]),
      "camera details": await image
        .clone()
        .jpeg()
        .withExif({ IFD0: { Copyright: "secret place" } })
        .toBuffer(),
      truncated: good.subarray(0, good.length - 40),
      "added data": Buffer.concat([good, Buffer.from("PK\u0003\u0004 archive")]),
      small: await jpeg(100, 100),
      wide: await jpeg(4100, 300),
      "too heavy": Buffer.alloc(700_001, 1),
    };
    for (const [name, file] of Object.entries(cases)) {
      const reply = await upload(file);
      expect([name, reply.status]).toEqual([name, 400]);
      expect(errorsOf(reply.body)).toHaveProperty("file");
    }
    expect((await upload("not base64!")).status).toBe(400);
    expect(errorsOf((await upload(good, "content", { p_rights_note: " " })).body)).toHaveProperty(
      "rightsNote",
    );
    expect((await upload(good, "kitchen")).status).toBe(403);
    expect((await upload(good, "content", { p_location_id: paris })).status).toBe(404);
  });
});
