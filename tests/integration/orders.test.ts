/* eslint-disable @typescript-eslint/no-explicit-any -- raw replies are asserted, not used */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  atOnce,
  dayAhead,
  type Dishes,
  line,
  newRestaurant,
  openKitchen,
  order,
  pickupTimes,
  quote,
  retire,
  tableCode,
  type TestRestaurant,
} from "./booking-support";
import {
  fromAddress,
  hire,
  locationId,
  newAddress,
  newPerson,
  newVisitor,
  openDatabase,
  type Person,
  rpc,
} from "./support";

let db: Client;
let place: TestRestaurant;
let dishes: Dishes;
let noon: string;
const day = dayAhead(2);
const guest = (name: string, args: Record<string, unknown>) =>
  rpc(name, null, args, fromAddress(newAddress()));

beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] }, { hours: [0, 1440] });
  dishes = await openKitchen(db, place, { perSlot: 50 });
  noon = (await pickupTimes(place.id, day)).times.find((t) => t.label === "12:00")!.startsAt;
});
afterAll(async () => {
  // Every stored order adds up, whatever the tests did.
  const { rows } = await db.query(
    `select o.id from app.orders o join app.order_items i on i.order_id = o.id group by o.id
     having sum(i.line_minor) <> o.subtotal_minor or sum(i.tax_minor) <> o.tax_minor
       or sum(i.discount_minor) <> o.discount_minor`,
  );
  expect(rows).toEqual([]);
  await retire(db);
  await db.end();
});

describe("prices", () => {
  test("the server prices dishes, choices and the tax inside them", async () => {
    const { body } = await quote(place.id, [
      line(dishes.plain, 2),
      line(dishes.steak, 1, [dishes.extra], "Medium"),
      line(dishes.odd, 3),
    ]);
    expect(body).toMatchObject({ currency: "EUR", problems: [], subtotal: 5249, total: 5249 });
    // 20 percent inside 52.49 is 8.748, so 8.75. The lines share exactly that.
    expect(body.tax).toBe(875);
    expect(body.lines.map((l: any) => l.total)).toEqual([2000, 2250, 999]);
    expect(body.lines.map((l: any) => l.tax)).toEqual([333, 375, 167]);
    expect(body.lines[1]).toMatchObject({
      unit: 2250,
      note: "Medium",
      options: [{ choice: "Side", name: "Fries", price: 250 }],
    });
  });

  test("shares of an amount always add up", async () => {
    const { rows } = await db.query(
      `select bool_and((select sum(x) from unnest(private.share(a, w)) x) = a) ok
       from (select (random() * 100000)::bigint a, array(select 1 + (random() * 9999)::bigint
         from generate_series(1, 1 + (g % 30))) w from generate_series(1, 500) g) s`,
    );
    expect(rows[0].ok).toBe(true);
  });

  test("wrong choices, unknown and sold-out dishes are named, and there is no total", async () => {
    const other = await newRestaurant(db, {});
    const foreign = await openKitchen(db, other);
    await db.query("update app.menu_items set sold_out = true where id = $1", [dishes.odd]);
    const { body } = await quote(place.id, [
      line(dishes.steak),
      line(dishes.steak, 1, [dishes.free, dishes.extra]),
      line(dishes.steak, 1, [dishes.free, dishes.free]),
      line(dishes.plain, 1, [dishes.free]),
      line(dishes.odd),
      line(foreign.plain),
      line(dishes.plain),
    ]);
    await db.query("update app.menu_items set sold_out = false where id = $1", [dishes.odd]);
    expect(body.problems.map((p: any) => [p.line, p.reason])).toEqual([
      [0, "choices"],
      [1, "choices"],
      [2, "choices"],
      [3, "choices"],
      [4, "sold_out"],
      [5, "gone"],
    ]);
    expect([body.quote, body.total]).toEqual([null, undefined]);
  });

  test("quantities and shapes that make no sense are refused", async () => {
    for (const bad of [
      [],
      null,
      "x",
      {},
      [line(dishes.plain, 0)],
      [line(dishes.plain, -1)],
      [line(dishes.plain, 21)],
      [line(dishes.plain, 1.5)],
      [{ ...line(dishes.plain), quantity: "2" }],
      [line("nope")],
      [{ itemId: dishes.plain, quantity: 1 }],
      [{ ...line(dishes.plain), options: [1] }],
      [line(dishes.plain, 1, [], "x".repeat(121))],
      [line(dishes.plain, 1, [], "bell\u0007")],
      Array.from({ length: 31 }, () => line(dishes.plain)),
    ]) {
      const reply = await quote(place.id, bad);
      expect([reply.status, reply.body.code], JSON.stringify(bad)?.slice(0, 80)).toEqual([
        400,
        "invalid",
      ]);
    }
  });
});

describe("placing an order", () => {
  test("a guest orders for pickup and follows it with a private link", async () => {
    const lines = [line(dishes.plain, 2), line(dishes.steak, 1, [dishes.free])];
    const made = await order(place.id, lines, { p_pickup_at: noon, p_note: "Side door" });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({
      status: "placed",
      mode: "pickup",
      table: null,
      total: 4000,
      tax: 667,
      name: "Test Guest",
      note: "Side door",
      canCancel: true,
    });
    const seen = await guest("open_order", { p_token: made.body.token });
    expect(seen.body.steps.map((s: any) => s.status)).toEqual(["placed"]);
    expect(JSON.stringify(seen.body)).not.toContain("example.invalid");
    // A booking function does not accept the link of an order.
    expect((await guest("open_booking", { p_token: made.body.token })).body).toBeNull();

    const cancelled = await guest("cancel_order", { p_token: made.body.token, p_version: 1 });
    expect(cancelled.body).toMatchObject({ status: "cancelled", version: 2, canCancel: false });
    expect(
      (await guest("cancel_order", { p_token: made.body.token, p_version: 2 })).body.code,
    ).toBe("not_allowed");
    const { rows } = await db.query(
      "select topic from app.outbox_events where resource_id = $1 order by id",
      [made.body.id],
    );
    expect(rows.map((row) => row.topic)).toEqual(["order.placed", "order.cancelled"]);
  });

  test("a price from the browser never counts", async () => {
    const lines = [{ ...line(dishes.plain), price: 1, unit: 1, total: 1 }];
    const made = await order(place.id, lines, { p_pickup_at: noon });
    expect(made.body.total).toBe(1000);
    const forged = await order(place.id, lines, { p_pickup_at: noon, p_quote: "0".repeat(64) });
    expect([forged.status, forged.body.code]).toEqual([409, "quote_changed"]);
    const missing = await order(place.id, lines, { p_pickup_at: noon, p_quote: null });
    expect(missing.body.code).toBe("quote_changed");
    // A total agreed for one dish does not buy two.
    const { quote: cheap } = (await quote(place.id, [line(dishes.plain)])).body;
    const more = await order(place.id, [line(dishes.plain, 2)], {
      p_pickup_at: noon,
      p_quote: cheap,
    });
    expect(more.body.code).toBe("quote_changed");
  });

  test("a change on the menu, the rate or the stock needs a new look at the total", async () => {
    const shop = await newRestaurant(db, {}, { hours: [0, 1440] });
    const menu = await openKitchen(db, shop);
    const lines = [line(menu.plain)];
    const at = (await pickupTimes(shop.id, day)).times[0]!.startsAt;
    const old = (await quote(shop.id, lines)).body.quote;
    const tryOld = async () =>
      (await order(shop.id, lines, { p_pickup_at: at, p_quote: old })).body.code;
    await db.query("update app.locations set tax_rate = 1000 where id = $1", [shop.id]);
    expect(await tryOld()).toBe("quote_changed");
    await db.query("update app.locations set tax_rate = 2000 where id = $1", [shop.id]);
    await db.query("update app.menu_items set sold_out = true where id = $1", [menu.plain]);
    expect(await tryOld()).toBe("quote_changed");
    await db.query("update app.menu_items set sold_out = false where id = $1", [menu.plain]);
    const placed = await order(shop.id, lines, { p_pickup_at: at, p_quote: old });
    expect(placed.status).toBe(200);
    // A new price reaches new orders only.
    await db.query(
      `select private.publish_document(jsonb_populate_record(d, jsonb_build_object('draft',
         jsonb_set(d.draft, '{sections,0,items,0,price}', '1500'))))
       from app.documents d where location_id = $1 and kind = 'menu'`,
      [shop.id],
    );
    expect(await tryOld()).toBe("quote_changed");
    expect((await quote(shop.id, lines)).body.total).toBe(1500);
    const kept = await guest("open_order", { p_token: placed.body.token });
    expect([kept.body.total, kept.body.lines[0].unit]).toEqual([1000, 1000]);
  });

  test("sending the same order at the same moment makes one order", async () => {
    const lines = [line(dishes.plain)];
    const p_key = randomUUID();
    const p_quote = (await quote(place.id, lines)).body.quote;
    const send = (more = {}) =>
      order(place.id, lines, { p_pickup_at: noon, p_key, p_quote, ...more });
    const replies = await Promise.all([1, 2, 3, 4].map(() => send()));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(new Set(replies.map((r) => r.body.id)).size).toBe(1);
    expect((await send({ p_name: "Somebody Else" })).body.code).toBe("not_allowed");
  });

  test("a pickup time takes only as many orders as the kitchen allows", async () => {
    const shop = await newRestaurant(db, {}, { hours: [0, 1440] });
    const menu = await openKitchen(db, shop, { perSlot: 2 });
    const at = (await pickupTimes(shop.id, day)).times[4]!;
    const replies = await atOnce(
      [1, 2, 3, 4, 5].map(
        () => () => order(shop.id, [line(menu.plain)], { p_pickup_at: at.startsAt }),
      ),
    );
    expect(replies.filter((r) => r.status === 200)).toHaveLength(2);
    expect(replies.find((r) => r.status !== 200)?.body.code).toBe("invalid");
    const after = (await pickupTimes(shop.id, day)).times[4]!;
    expect(after).toEqual({ ...at, available: false });
    // A cancelled order gives its place back.
    const token = replies.find((r) => r.status === 200)!.body.token;
    await guest("cancel_order", { p_token: token, p_version: 1 });
    expect((await pickupTimes(shop.id, day)).times[4]!.available).toBe(true);
  });

  test("times outside service, too soon, too far ahead or on closed days are refused", async () => {
    const shop = await newRestaurant(db, {}, { hours: [720, 900] });
    const menu = await openKitchen(db, shop);
    const { times } = await pickupTimes(shop.id, day);
    expect([times[0]?.label, times.at(-1)?.label]).toEqual(["12:00", "14:30"]);
    const first = Date.parse(times[0]!.startsAt);
    for (const at of [
      first - 900_000,
      first + 60_000,
      first + 10_800_000,
      first - 7 * 86_400_000,
      first + 14 * 86_400_000,
    ]) {
      const reply = await order(shop.id, [line(menu.plain)], {
        p_pickup_at: new Date(at).toISOString(),
      });
      expect(reply.body.code, new Date(at).toISOString()).toBe("invalid");
    }
    await db.query(
      `insert into app.closures (org_id, location_id, span, reason)
       select org_id, id, tstzrange($2, $2::timestamptz + interval '1 day'), 'Holiday' from app.locations where id = $1`,
      [shop.id, times[0]!.startsAt],
    );
    expect((await pickupTimes(shop.id, day)).times).toEqual([]);
    await db.query("update app.locations set takes_orders = false where id = $1", [shop.id]);
    expect((await pickupTimes(shop.id, day)).reason).toBe("no_orders");
    const off = await order(shop.id, [line(menu.plain)], { p_pickup_at: times[0]!.startsAt });
    expect(off.body.code).toBe("not_allowed");
  });

  test("details are checked, and a table order needs only a name", async () => {
    const lines = [line(dishes.plain)];
    const bad = await order(place.id, lines, {
      p_pickup_at: noon,
      p_name: " ",
      p_email: null,
      p_agreed: false,
    });
    expect(Object.keys(JSON.parse(bad.body.details).fieldErrors).sort()).toEqual([
      "agreed",
      "email",
      "name",
    ]);
    const p_table = await tableCode(db, place.tables.T1!);
    const made = await order(place.id, lines, { p_table, p_email: null });
    expect(made.body).toMatchObject({ mode: "dine_in", table: "T1", pickupAt: null });
  });
});

describe("table codes", () => {
  test("only the real code of an active table works, and a new code ends the old one", async () => {
    const shop = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] }, { hours: [0, 1440] });
    const menu = await openKitchen(db, shop);
    const boss = await newPerson("manager");
    await hire(db, boss, "manager", shop.slug);
    const settings = await rpc("get_ordering", boss.token, { p_location_id: shop.id });
    const [one, two] = settings.body.tables;
    const seen = await guest("open_table", { p_code: one.link });
    expect(seen.body).toMatchObject({ table: "T1", slug: shop.slug, open: true });

    const mixed = one.link.slice(0, 32) + two.link.slice(32);
    const elsewhere = await tableCode(db, place.tables.T1!);
    for (const code of [mixed, one.link.slice(0, -1), "", "x", `${one.link}A`, null]) {
      expect((await guest("open_table", { p_code: code })).body, String(code)).toBeNull();
    }
    for (const p_table of [mixed, "", elsewhere]) {
      const reply = await order(shop.id, [line(menu.plain)], { p_table });
      expect([reply.status, reply.body.code]).toEqual([404, "not_found"]);
    }
    await rpc("renew_table_code", boss.token, { p_location_id: shop.id, p_table_id: one.id });
    expect((await guest("open_table", { p_code: one.link })).body).toBeNull();
    expect((await guest("open_table", { p_code: two.link })).body.table).toBe("T2");
    await db.query("update app.dining_tables set active = false where id = $1", [two.id]);
    expect((await guest("open_table", { p_code: two.link })).body).toBeNull();
  });

  test("a table cannot order while the restaurant is closed", async () => {
    const shop = await newRestaurant(db, { T1: [1, 2] }, { hours: [0, 1440] });
    const menu = await openKitchen(db, shop);
    await db.query(
      `insert into app.closures (org_id, location_id, span, reason)
       select org_id, id, tstzrange(now() - interval '1 hour', now() + interval '1 hour'), 'Party'
       from app.locations where id = $1`,
      [shop.id],
    );
    const p_table = await tableCode(db, shop.tables.T1!);
    expect((await guest("open_table", { p_code: p_table })).body.open).toBe(false);
    expect((await order(shop.id, [line(menu.plain)], { p_table })).body.code).toBe("not_allowed");
  });
});

describe("staff", () => {
  let manager: Person;
  let server: Person;
  let kitchen: Person;
  let paris: Person;
  beforeAll(async () => {
    [manager, server, kitchen, paris] = (await Promise.all(
      ["manager", "server", "kitchen", "paris"].map(newPerson),
    )) as [Person, Person, Person, Person];
    await hire(db, manager, "manager", place.slug);
    await hire(db, server, "server", place.slug);
    await hire(db, kitchen, "kitchen", place.slug);
    await hire(db, paris, "server", "paris");
  });
  const make = async () =>
    (await order(place.id, [line(dishes.plain)], { p_pickup_at: noon })).body as any;
  const set = (person: Person, id: string, version: number, status: string, reason?: string) =>
    rpc("set_order_status", person.token, {
      p_order_id: id,
      p_version: version,
      p_status: status,
      p_reason: reason ?? null,
    });

  test("an order goes through its steps, each by the right role", async () => {
    const { id, token } = await make();
    expect((await set(kitchen, id, 1, "accepted")).status).toBe(403);
    expect((await set(server, id, 1, "accepted")).status).toBe(204);
    expect((await guest("cancel_order", { p_token: token, p_version: 2 })).body.code).toBe(
      "not_allowed",
    );
    expect((await set(server, id, 2, "preparing")).status).toBe(403);
    expect((await set(kitchen, id, 2, "preparing")).status).toBe(204);
    // Someone still looking at the old state changes nothing.
    expect((await set(kitchen, id, 2, "preparing")).body.code).toBe("changed_elsewhere");
    expect((await set(server, id, 3, "cancelled", "Too late")).status).toBe(403);
    expect((await set(kitchen, id, 3, "ready")).status).toBe(204);
    expect((await set(server, id, 4, "served")).body.code).toBe("not_allowed");
    expect((await set(server, id, 4, "collected")).status).toBe(204);
    // Closing the bill finishes an order. Nobody can skip the payment.
    expect((await set(server, id, 5, "completed")).status).toBe(400);
    expect((await set(server, id, 5, "placed")).status).toBe(400);
    const seen = await rpc("get_order", server.token, { p_order_id: id });
    expect(seen.body.events.map((e: any) => e.to)).toEqual([
      "collected",
      "ready",
      "preparing",
      "accepted",
      "placed",
    ]);
    expect(seen.body.contact.email).toBe("g***@example.invalid");
  });

  test("rejecting needs a reason, which the guest reads", async () => {
    const { id, token } = await make();
    expect((await set(server, id, 1, "rejected")).body.code).toBe("invalid");
    expect((await set(server, id, 1, "rejected", "The oven is down")).status).toBe(204);
    const seen = await guest("open_order", { p_token: token });
    expect(seen.body.steps.at(-1)).toMatchObject({
      status: "rejected",
      reason: "The oven is down",
    });
  });

  test("two people accepting at once act once", async () => {
    const { id } = await make();
    const replies = await Promise.all([1, 2, 3].map(() => set(server, id, 1, "accepted")));
    expect(replies.map((r) => r.status).sort()).toEqual([204, 409, 409]);
  });

  test("another restaurant, the kitchen and strangers cannot read orders", async () => {
    const { id } = await make();
    const list = { p_location_id: place.id, p_date: dayAhead(0) };
    expect((await rpc("list_orders", server.token, list)).body.length).toBeGreaterThan(0);
    expect((await rpc("list_orders", paris.token, list)).status).toBe(404);
    expect((await rpc("list_orders", kitchen.token, list)).status).toBe(403);
    expect((await rpc("list_orders", null, list)).status).toBe(401);
    expect((await rpc("get_order", paris.token, { p_order_id: id })).status).toBe(404);
    expect((await set(paris, id, 1, "accepted")).status).toBe(404);
    expect((await rpc("get_ordering", server.token, { p_location_id: place.id })).status).toBe(403);
  });

  test("a manager changes the ordering rules, within limits", async () => {
    const rules = {
      p_location_id: place.id,
      p_version: (await rpc("get_ordering", manager.token, { p_location_id: place.id })).body
        .version,
      p_takes_orders: true,
      p_table_orders: true,
      p_lead_minutes: 30,
      p_per_slot: 50,
      p_tax_rate: 2000,
    };
    const bad = await rpc("save_ordering", manager.token, {
      ...rules,
      p_lead_minutes: 5,
      p_per_slot: 0,
      p_tax_rate: 3001,
    });
    expect(Object.keys(JSON.parse(bad.body.details).fieldErrors)).toHaveLength(3);
    expect((await rpc("save_ordering", manager.token, rules)).status).toBe(204);
    expect((await rpc("save_ordering", manager.token, rules)).body.code).toBe("changed_elsewhere");
    expect((await rpc("save_ordering", server.token, rules)).status).toBe(403);
  });

  test("an order's history cannot be rewritten, and old details are erased", async () => {
    const { id } = await make();
    await expect(
      db.query("update app.order_events set reason = 'x' where order_id = $1", [id]),
    ).rejects.toThrow("cannot be changed");
    await db.query(
      `update app.guest_contacts set erase_after = now() - interval '1 minute'
       where id = (select contact_id from app.orders where id = $1)`,
      [id],
    );
    await db.query("select private.erase_old_contacts()");
    const seen = await rpc("get_order", server.token, { p_order_id: id });
    expect(seen.body).toMatchObject({ name: "Erased", contact: { erased: true, email: null } });
    expect(seen.body.total).toBe(1000);
  });
});

test("a demo has its own orders, which only its visitor can add to", async () => {
  const [visitor, stranger] = [await newVisitor(), await newVisitor()];
  for (const { token } of [visitor, stranger]) {
    await rpc("start_demo", token, {}, fromAddress(newAddress()));
  }
  const { rows } = await db.query("select org_id from app.demo_sessions where user_id = $1", [
    visitor.id,
  ]);
  const london = await locationId(db, "london", rows[0].org_id);
  const list = { p_location_id: london, p_date: dayAhead(0, "Europe/London") };
  expect((await rpc("list_orders", visitor.token, list)).body).toHaveLength(3);
  expect((await rpc("list_orders", stranger.token, list)).status).toBe(404);
  const item = await db.query(
    "select id from app.menu_items where location_id = $1 and code = 'S01'",
    [london],
  );
  const lines = [line(item.rows[0].id)];
  // Tables in a demo order at any hour, so a visitor can try it.
  const table = await db.query(
    "select id from app.dining_tables where location_id = $1 and code = 'T1'",
    [london],
  );
  const p_table = await tableCode(db, table.rows[0].id);
  expect((await order(london, lines, { p_table }, visitor.token)).status).toBe(200);
  expect((await order(london, lines, { p_table }, stranger.token)).status).toBe(404);
  expect((await quote(london, lines)).status).toBe(404);
  expect((await rpc("end_demo", visitor.token)).status).toBeLessThan(300);
});
