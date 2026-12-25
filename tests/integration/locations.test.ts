import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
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
let org: string;
let london: string;
let paris: string;
const people: Record<string, Person> = {};
const token = (name: string) => people[name]?.token ?? "";
const errorsOf = (body: { details: string }) => JSON.parse(body.details).fieldErrors;

beforeAll(async () => {
  db = await openDatabase();
  london = await locationId(db, "london");
  paris = await locationId(db, "paris");
  org = (await db.query("select org_id from app.locations where id = $1", [london])).rows[0].org_id;
  for (const role of ["owner", "manager", "host"]) {
    people[role] = await newPerson(role);
    await hire(db, people[role], role, "london");
  }
});
afterAll(async () => {
  // Later test files expect the three seeded restaurants only.
  await db.query(
    `update app.locations set published = false, archived_at = now()
     where org_id = $1 and slug not in ('london', 'paris', 'amsterdam')`,
    [org],
  );
  await db.end();
});

const get = async (id: string, who = "owner") =>
  (await rpc("get_location", token(who), { p_location_id: id })).body[0];
const create = (overrides: Record<string, unknown> = {}, who = "owner") =>
  rpc("create_location", token(who), {
    p_org_id: org,
    p_name: "Test Ember",
    p_city: "Lisbon",
    p_slug: `test-${randomUUID()}`,
    p_currency: "EUR",
    p_time_zone: "Europe/Lisbon",
    p_locale: "pt-PT",
    ...overrides,
  });
const status = (id: string, version: number, to: string, who = "owner") =>
  rpc("set_location_status", token(who), {
    p_location_id: id,
    p_version: version,
    p_status: to,
  });
const details = (id: string, version: number, extra: Record<string, unknown> = {}, who = "owner") =>
  rpc("save_location_details", token(who), {
    p_location_id: id,
    p_version: version,
    p_intro: "A quiet room.",
    p_access_note: "Step-free.",
    p_booking_window_days: 30,
    p_min_notice_minutes: 60,
    p_max_party: 8,
    ...extra,
  });
const hours = (id: string, version: number, list: unknown, who = "owner") =>
  rpc("save_service_hours", token(who), {
    p_location_id: id,
    p_version: version,
    p_slot_minutes: 30,
    p_seating_minutes: 120,
    p_turnover_minutes: 15,
    p_hours: list,
  });
const LUNCH = { day: 1, start: 720, end: 900 };
const DINNER = { day: 1, start: 1080, end: 1440 };
const publicSlugs = async () =>
  (await rest("public_locations?select=slug", null)).body.map((row: { slug: string }) => row.slug);

describe("a new restaurant", () => {
  test("goes from draft to public only when it is complete, and back", async () => {
    const slug = `lisbon-${randomUUID().slice(0, 8)}`;
    const id = (await create({ p_slug: slug })).body;
    expect((await get(id)).publish_problems).toEqual(["intro", "accessNote", "hours"]);
    expect((await status(id, 1, "published")).body.code).toBe("not_ready");
    expect(await publicSlugs()).not.toContain(slug);

    expect((await details(id, 1)).status).toBe(204);
    expect((await hours(id, 2, [DINNER, LUNCH])).status).toBe(204);
    expect((await status(id, 3, "published")).status).toBe(204);
    const { body } = await rest(`public_locations?slug=eq.${slug}`, null);
    expect(body).toMatchObject([
      {
        slug,
        currency: "EUR",
        time_zone: "Europe/Lisbon",
        booking_window_days: 30,
        hours: [LUNCH, DINNER],
      },
    ]);

    expect((await status(id, 4, "archived")).body.code).toBe("not_allowed");
    expect((await status(id, 4, "draft")).status).toBe(204);
    expect(await publicSlugs()).not.toContain(slug);
    expect((await status(id, 5, "archived")).status).toBe(204);
    expect((await rpc("get_location", token("owner"), { p_location_id: id })).status).toBe(404);
    const listed = (await rpc("list_locations", token("owner"), { p_org_id: org })).body;
    expect(listed.find((row: { slug: string }) => row.slug === slug).status).toBe("archived");
    expect((await status(id, 6, "published")).body.code).toBe("not_allowed");
    expect((await status(id, 6, "draft")).status).toBe(204);
  });

  test("refuses bad input with a message per field", async () => {
    const reply = await create({
      p_name: " ",
      p_city: "x".repeat(81),
      p_slug: "../admin",
      p_currency: "USD",
      p_time_zone: "Mars/Base",
      p_locale: "english",
    });
    expect(reply.status).toBe(400);
    expect(Object.keys(errorsOf(reply.body)).sort()).toEqual([
      "city",
      "currency",
      "locale",
      "name",
      "slug",
      "timeZone",
    ]);
    expect(errorsOf((await create({ p_slug: "london" })).body)).toHaveProperty("slug");
    for (const slug of ["A", "a--b", "-a", "a b", "", null, "é", "a\n"]) {
      expect((await create({ p_slug: slug })).status, String(slug)).toBe(400);
    }
  });

  test("two people adding the same address at once create one restaurant", async () => {
    const slug = `race-${randomUUID()}`;
    const replies = await Promise.all(Array.from({ length: 6 }, () => create({ p_slug: slug })));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 400, 400, 400, 400, 400]);
  });
});

describe("who may change what", () => {
  test("only an owner may add, rename, publish or list every restaurant", async () => {
    const { version } = await get(london);
    for (const who of ["manager", "host"]) {
      expect((await create({}, who)).status).toBe(404);
      expect((await rpc("list_locations", token(who), { p_org_id: org })).status).toBe(404);
      expect((await status(london, version, "draft", who)).status).toBe(403);
      const rename = await rpc("save_location_identity", token(who), {
        p_location_id: london,
        p_version: version,
        p_name: "Taken over",
        p_city: "London",
        p_currency: "GBP",
        p_time_zone: "Europe/London",
        p_locale: "en-GB",
      });
      expect(rename.status).toBe(403);
    }
    expect((await get(london)).version).toBe(version);
  });

  test("a manager edits guest details and hours at their own branch only", async () => {
    const before = await get(london, "manager");
    const same = {
      p_intro: before.intro,
      p_access_note: before.access_note,
      p_booking_window_days: before.booking_window_days,
      p_min_notice_minutes: before.min_notice_minutes,
      p_max_party: before.max_party,
    };
    expect((await details(london, before.version, same, "manager")).status).toBe(204);
    expect((await hours(london, before.version + 1, before.hours, "manager")).status).toBe(204);
    expect((await details(paris, 1, {}, "manager")).status).toBe(404);
    expect((await hours(paris, 1, [DINNER], "manager")).status).toBe(404);
    expect((await status(paris, 1, "draft", "manager")).status).toBe(404);
    expect((await rpc("get_location", token("manager"), { p_location_id: paris })).status).toBe(
      404,
    );
    expect((await details(london, before.version + 2, {}, "host")).status).toBe(403);
    expect((await hours(london, before.version + 2, [], "host")).status).toBe(403);
    expect((await rpc("get_location", token("host"), { p_location_id: london })).status).toBe(200);
  });

  test("a demo owner cannot touch the public restaurants or list their group", async () => {
    const visitor = await newVisitor();
    await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
    people.visitor = { ...visitor, email: "", password: "", refresh: "" };
    const { version } = await get(london);
    expect((await create({}, "visitor")).status).toBe(404);
    expect((await rpc("list_locations", visitor.token, { p_org_id: org })).status).toBe(404);
    expect((await status(london, version, "draft", "visitor")).status).toBe(404);
    expect((await details(london, version, {}, "visitor")).status).toBe(404);
    const mine = (await rpc("my_access", visitor.token)).body;
    // Publishing inside the demo never reaches the public site.
    const added = await create({ p_org_id: mine[0].org_id, p_slug: "demo-only" }, "visitor");
    await details(added.body, 1, {}, "visitor");
    await hours(added.body, 2, [DINNER], "visitor");
    expect((await status(added.body, 3, "published", "visitor")).status).toBe(204);
    expect(await publicSlugs()).not.toContain("demo-only");
    // Four restaurants exist now; the demo stops at eight.
    const more = await Promise.all(
      Array.from({ length: 7 }, () => create({ p_org_id: mine[0].org_id }, "visitor")),
    );
    expect(more.filter((reply) => reply.status === 200)).toHaveLength(4);
    expect(more.filter((reply) => reply.body.code === "limit_reached")).toHaveLength(3);
  });

  test("nobody without a session can call any of it", async () => {
    for (const reply of [
      await rpc("get_location", null, { p_location_id: london }),
      await rpc("list_locations", null, { p_org_id: org }),
      await rpc("my_second_step", null),
    ]) {
      expect(reply.status).toBe(401);
    }
  });
});

describe("safe editing", () => {
  test("an edit based on an old copy is refused and changes nothing", async () => {
    const id = (await create()).body;
    const replies = await Promise.all(
      Array.from({ length: 5 }, (_, i) => details(id, 1, { p_intro: `Version ${i}` })),
    );
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 409, 409, 409, 409]);
    expect(replies.find((reply) => reply.status === 409)?.body.code).toBe("changed_elsewhere");
    expect((await get(id)).version).toBe(2);
  });

  test("currency and time zone are fixed after the first publication", async () => {
    const { version } = await get(paris);
    const reply = await rpc("save_location_identity", token("owner"), {
      p_location_id: paris,
      p_version: version,
      p_name: "Atelier Ember",
      p_city: "Paris",
      p_currency: "GBP",
      p_time_zone: "Europe/London",
      p_locale: "fr-FR",
    });
    expect(Object.keys(errorsOf(reply.body)).sort()).toEqual(["currency", "timeZone"]);
    await expect(
      db.query("update app.locations set published = true, archived_at = now() where id = $1", [
        paris,
      ]),
    ).rejects.toThrow(/locations_archived_not_published/);
  });

  test("hours must be valid, separate and long enough", async () => {
    const id = (await create()).body;
    for (const list of [
      "x",
      null,
      {},
      [1],
      [{}],
      [{ day: 7, start: 600, end: 900 }],
      [{ day: 1, start: -5, end: 900 }],
      [{ day: 1, start: 600.5, end: 900 }],
      [{ day: 1, start: 900, end: 600 }],
      [{ day: 1, start: 1300, end: 1441 }],
      [{ day: 1, start: 600, end: 700 }],
      [LUNCH, { ...LUNCH, start: 780, end: 960 }],
      Array.from({ length: 22 }, () => LUNCH),
    ]) {
      const reply = await hours(id, 1, list);
      expect(reply.status, JSON.stringify(list)).toBe(400);
      expect(errorsOf(reply.body)).toHaveProperty("hours");
    }
    // One service may start exactly when another ends.
    expect((await hours(id, 1, [LUNCH, { day: 1, start: 900, end: 1080 }])).status).toBe(204);
  });

  test("a public restaurant cannot lose its hours or description", async () => {
    const { version } = await get(paris);
    expect(errorsOf((await hours(paris, version, [])).body)).toHaveProperty("hours");
    expect(errorsOf((await details(paris, version, { p_intro: " " })).body)).toHaveProperty(
      "intro",
    );
  });

  test("the last restaurant cannot be archived, even by two requests at once", async () => {
    const visitor = await newVisitor();
    await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
    people.last = { ...visitor, email: "", password: "", refresh: "" };
    const all = (await rpc("my_access", visitor.token)).body as { location_id: string }[];
    for (const { location_id: id } of all) await status(id, 1, "draft", "last");
    const replies = await Promise.all(
      all.map(({ location_id: id }) => status(id, 2, "archived", "last")),
    );
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 204, 409]);
    expect((await rpc("my_access", visitor.token)).body).toHaveLength(1);
  });

  test("changes are recorded without their content", async () => {
    const id = (await create()).body;
    await details(id, 1, { p_intro: "Private wording" });
    const { body } = await rest(`audit_events?location_id=eq.${id}&order=id`, token("owner"));
    expect(body.map((row: { action: string }) => row.action)).toEqual([
      "location.created",
      "location.details_changed",
    ]);
    expect(JSON.stringify(body)).not.toContain("Private wording");
  });
});
