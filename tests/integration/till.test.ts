/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the assertions */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  atOnce,
  dayAhead,
  type Dishes,
  line,
  type Line,
  newRestaurant,
  openKitchen,
  order,
  pickupTimes,
  retire,
  tableCode,
  type TestRestaurant,
} from "./booking-support";
import { hire, newPerson, newVisitor, openDatabase, type Person, rpc } from "./support";

let db: Client;
let place: TestRestaurant;
let dishes: Dishes;
let manager: Person;
let server: Person;
let cashier: Person;
let kitchen: Person;
let paris: Person;
/** Each test sits at its own table. */
let seat = 0;
const nextTable = () => place.tables[`T${(seat += 1)}`]!;

beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(
    db,
    Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`T${i + 1}`, [1, 4]])),
    { hours: [0, 1440] },
  );
  dishes = await openKitchen(db, place);
  [manager, server, cashier, kitchen, paris] = (await Promise.all(
    ["manager", "server", "cashier", "kitchen", "paris"].map(newPerson),
  )) as [Person, Person, Person, Person, Person];
  await hire(db, manager, "manager", place.slug);
  await hire(db, server, "server", place.slug);
  await hire(db, cashier, "cashier", place.slug);
  await hire(db, kitchen, "kitchen", place.slug);
  await hire(db, paris, "manager", "paris");
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

async function send(lines: Line[], more: Record<string, unknown> = {}, who = server) {
  const p_quote =
    "p_quote" in more
      ? null
      : (await rpc("quote_till_order", who.token, { p_location_id: place.id, p_lines: lines })).body
          .quote;
  return rpc("send_till_order", who.token, {
    p_location_id: place.id,
    p_bill_id: null,
    p_table_id: null,
    p_guests: null,
    p_name: null,
    p_ready_minutes: null,
    p_lines: lines,
    p_quote,
    p_note: null,
    p_key: randomUUID(),
    ...more,
  });
}
const bill = async (id: string, who = server) =>
  (await rpc("get_bill", who.token, { p_bill_id: id })).body as any;
const pay = (
  id: string,
  version: number,
  amount: number,
  more: Record<string, unknown> = {},
  who = cashier,
) =>
  rpc("add_payment", who.token, {
    p_bill_id: id,
    p_version: version,
    p_method: "card",
    p_amount: amount,
    p_received: null,
    p_items: null,
    p_key: randomUUID(),
    ...more,
  });
const close = async (id: string, who = cashier) =>
  rpc("close_bill", who.token, { p_bill_id: id, p_version: (await bill(id)).version });
const refund = (id: string, amount: number, reason: string | null, who = manager, key?: string) =>
  rpc("refund_payment", who.token, {
    p_payment_id: id,
    p_amount: amount,
    p_reason: reason,
    p_key: key ?? randomUUID(),
  });
const tickets = async (who = kitchen) =>
  (await rpc("list_tickets", who.token, { p_location_id: place.id })).body.tickets as any[];
const ticket = async (id: string) => (await tickets()).find((item) => item.id === id);
const set = (who: Person, id: string, version: number, status: string, reason?: string) =>
  rpc("set_order_status", who.token, {
    p_order_id: id,
    p_version: version,
    p_status: status,
    p_reason: reason ?? null,
  });
/** Takes an order that is already accepted to the guest. */
async function serve(id: string, end: "served" | "collected" = "served") {
  expect((await set(kitchen, id, 2, "preparing")).status).toBe(204);
  expect((await set(kitchen, id, 3, "ready")).status).toBe(204);
  expect((await set(server, id, 4, end)).status).toBe(204);
}

describe("entering orders", () => {
  test("an order from the till reaches the kitchen once and joins the table's bill", async () => {
    const table = nextTable();
    const first = await send([line(dishes.steak, 2, [dishes.extra], "Rare")], {
      p_table_id: table,
      p_guests: 3,
      p_note: "Bring together",
    });
    expect(first.status).toBe(200);
    const seen = await bill(first.body);
    expect(seen).toMatchObject({ guests: 3, total: 4500, paid: 0, due: 4500, cooking: 1 });
    expect(seen.orders[0]).toMatchObject({ status: "accepted", channel: "staff", mode: "dine_in" });
    expect(await ticket(seen.orders[0].id)).toMatchObject({
      status: "accepted",
      note: "Bring together",
      lines: [{ quantity: 2, name: "Steak", options: ["Fries"], note: "Rare", done: false }],
    });
    // The next round joins the same bill, whether it names the table or the bill.
    expect((await send([line(dishes.plain)], { p_table_id: table })).body).toBe(first.body);
    expect((await send([line(dishes.odd)], { p_bill_id: first.body })).body).toBe(first.body);
    expect(await bill(first.body)).toMatchObject({ guests: 3, total: 5833, cooking: 3 });
  });

  test("two servers at one new table open one bill, and a repeated request adds nothing", async () => {
    const table = nextTable();
    const p_key = randomUUID();
    const p_quote = (
      await rpc("quote_till_order", server.token, {
        p_location_id: place.id,
        p_lines: [line(dishes.plain)],
      })
    ).body.quote;
    const same = () => send([line(dishes.plain)], { p_table_id: table, p_key, p_quote });
    const other = () => send([line(dishes.odd)], { p_table_id: table }, manager);
    const replies = await Promise.all([same(), other(), same(), other(), same()]);
    expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(replies.map((reply) => reply.body)).size).toBe(1);
    const seen = await bill(replies[0]!.body);
    expect(seen.orders).toHaveLength(3);
    expect(seen.total).toBe(1000 + 333 * 2);
    expect(
      (await send([line(dishes.plain, 2)], { p_table_id: table, p_key, p_quote })).body.code,
    ).toBe("not_allowed");
  });

  test("a takeaway keeps the name off the kitchen ticket", async () => {
    const made = await send([line(dishes.plain)], { p_name: "Zofia", p_ready_minutes: 15 });
    const seen = await bill(made.body);
    expect(seen).toMatchObject({ table: null, name: "Zofia" });
    const shown = await ticket(seen.orders[0].id);
    expect(shown.dueAt).not.toBeNull();
    expect(JSON.stringify(await tickets())).not.toMatch(/Zofia|total|amount|example\.invalid/);
    expect((await send([line(dishes.plain)], { p_ready_minutes: null })).body.code).toBe("invalid");
  });

  test("prices, closed bills and other restaurants' tables are checked", async () => {
    const table = nextTable();
    const wrong = await send([line(dishes.plain)], { p_table_id: table, p_quote: "0".repeat(64) });
    expect(wrong.body.code).toBe("quote_changed");
    const { rows } = await db.query(
      `select t.id from app.dining_tables t join app.locations l on l.id = t.location_id
       where l.slug = 'paris' limit 1`,
    );
    expect((await send([line(dishes.plain)], { p_table_id: rows[0].id })).status).toBe(404);
    expect((await send([line(dishes.plain)], { p_bill_id: randomUUID() })).status).toBe(404);
    expect((await send([line(dishes.steak)], { p_table_id: table })).body.code).toBe(
      "quote_changed",
    );
    await db.query("update app.menu_items set sold_out = true where id = $1", [dishes.odd]);
    expect((await send([line(dishes.odd)], { p_table_id: table })).body.code).toBe("quote_changed");
    await db.query("update app.menu_items set sold_out = false where id = $1", [dishes.odd]);
  });

  test("orders from a table code and online orders join a bill when they are accepted", async () => {
    seat += 1;
    const code = `T${seat}`;
    const table = place.tables[code]!;
    const opened = await send([line(dishes.plain)], { p_table_id: table });
    const scanned = (
      await order(place.id, [line(dishes.odd)], {
        p_table: await tableCode(db, table),
        p_email: null,
      })
    ).body;
    expect((await bill(opened.body)).orders).toHaveLength(1);
    expect(await ticket(scanned.id)).toBeUndefined();
    // Several people press Accept at once.
    const replies = await Promise.all([1, 2, 3].map(() => set(server, scanned.id, 1, "accepted")));
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 409, 409]);
    expect(await bill(opened.body)).toMatchObject({ total: 1333, orders: [{}, {}] });
    expect((await tickets()).filter((item) => item.id === scanned.id)).toHaveLength(1);

    const at = (await pickupTimes(place.id, dayAhead(2))).times[40]!.startsAt;
    const online = (await order(place.id, [line(dishes.plain)], { p_pickup_at: at })).body;
    await set(server, online.id, 1, "accepted");
    const till = await rpc("get_till", server.token, { p_location_id: place.id });
    const pickup = till.body.open.find((item: any) => item.name === "Test Guest");
    expect(pickup).toMatchObject({ table: null, due: 1000 });
  });
});

describe("payments", () => {
  test("a split bill is paid to the last penny, and never more", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    // Three equal shares of 10.00.
    for (const [version, amount] of [
      [2, 334],
      [3, 333],
    ] as const) {
      const before = await bill(id);
      expect((await pay(id, before.version, amount)).status, String(version)).toBe(204);
    }
    const left = await bill(id);
    expect([left.paid, left.due]).toEqual([667, 333]);
    const over = await pay(id, left.version, 334);
    expect(JSON.parse(over.body.details).fieldErrors.amount).toMatch(/more than/);
    for (const amount of [0, -5]) {
      expect((await pay(id, left.version, amount)).body.code).toBe("invalid");
    }
    // The bill cannot close while money is due, or while the food is not out.
    expect((await close(id)).body.message).toMatch(/not paid yet/);
    const cash = { p_method: "cash", p_received: 300 };
    expect((await pay(id, left.version, 333, cash)).body.code).toBe("invalid");
    expect((await pay(id, left.version, 333, { ...cash, p_received: 500 })).status).toBe(204);
    expect(await bill(id)).toMatchObject({ paid: 1000, due: 0 });
    expect((await close(id)).body.message).toMatch(/has not reached the guest/);
    await serve(left.orders[0].id);
    expect((await close(id)).status).toBe(204);
    const over_ = await bill(id);
    expect(over_.closedAt).not.toBeNull();
    expect(over_.orders[0].status).toBe("completed");
    expect((await pay(id, over_.version, 1)).body.code).toBe("not_allowed");
    expect((await send([line(dishes.plain)], { p_bill_id: id })).body.code).toBe("not_allowed");
  });

  test("two cashiers cannot take the same money twice, and a repeated payment counts once", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    const { version } = await bill(id);
    const p_key = randomUUID();
    const replies = await atOnce([
      () => pay(id, version, 1000, { p_key }),
      () => pay(id, version, 1000, { p_key }),
      () => pay(id, version, 1000, {}, manager),
      () => pay(id, version, 1000, {}, manager),
    ]);
    expect(replies.filter((reply) => reply.status === 204).length).toBeGreaterThan(0);
    const seen = await bill(id);
    expect([seen.paid, seen.due, seen.payments.length]).toEqual([1000, 0, 1]);
    if (seen.payments[0].actor === "Test cashier") {
      expect((await pay(id, version, 1000, { p_key })).status).toBe(204);
      expect((await pay(id, version, 900, { p_key })).body.code).toBe("not_allowed");
      expect((await bill(id)).payments).toHaveLength(1);
    }
  });

  test("guests can pay for their own dishes, each dish once", async () => {
    const id = (await send([line(dishes.plain), line(dishes.odd, 3)], { p_table_id: nextTable() }))
      .body;
    const other = await bill((await send([line(dishes.plain)], { p_table_id: nextTable() })).body);
    let seen = await bill(id);
    const [plain, odd] = seen.orders[0].lines;
    expect((await pay(id, seen.version, 1, { p_items: [plain.id] })).body.code).toBe(
      "changed_elsewhere",
    );
    for (const p_items of [[], [other.orders[0].lines[0].id], [plain.id, plain.id]]) {
      expect((await pay(id, seen.version, 1000, { p_items })).body.code).toBe("invalid");
    }
    expect((await pay(id, seen.version, 1000, { p_items: [plain.id] })).status).toBe(204);
    seen = await bill(id);
    expect(seen.orders[0].lines.map((item: any) => item.paid)).toEqual([true, false]);
    expect((await pay(id, seen.version, 1000, { p_items: [plain.id] })).body.message).toMatch(
      /already paid/,
    );
    // A paid dish cannot be cancelled until its payment is given back.
    const [made] = seen.orders;
    expect((await set(server, made.id, 2, "cancelled", "Mistake")).body.message).toMatch(
      /Refund the payment first/,
    );
    const back = await refund(seen.payments[0].id, 1000, "Wrong dish");
    expect(back.status).toBe(204);
    seen = await bill(id);
    expect(seen).toMatchObject({ paid: 0, due: 1999 });
    expect(seen.orders[0].lines[0].paid).toBe(false);
    expect((await pay(id, seen.version, 999, { p_items: [odd.id] })).status).toBe(204);
  });

  test("a refund needs the right, a reason and money that was paid", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    await pay(id, (await bill(id)).version, 600);
    const [payment] = (await bill(id)).payments;
    expect((await refund(payment.id, 100, "Late", cashier)).status).toBe(403);
    expect((await refund(payment.id, 100, "Late", server)).status).toBe(403);
    expect((await refund(payment.id, 100, " ")).body.code).toBe("invalid");
    expect((await refund(payment.id, 601, "Late")).body.code).toBe("invalid");
    const key = randomUUID();
    const replies = await Promise.all(
      [1, 2, 3].map(() => refund(payment.id, 400, "Late", manager, key)),
    );
    expect(replies.map((reply) => reply.status)).toEqual([204, 204, 204]);
    expect(await bill(id)).toMatchObject({ paid: 200, due: 800 });
    expect((await refund(payment.id, 201, "Late")).body.code).toBe("invalid");
    // A refund cannot itself be refunded.
    const given = (await bill(id)).payments.find((item: any) => item.kind === "refund");
    expect((await refund(given.id, 1, "Late")).status).toBe(404);
    const { rows } = await db.query(
      "select action, summary from app.audit_events where resource_id = $1",
      [id],
    );
    expect(rows).toEqual([{ action: "bill.refunded", summary: { amount: 400 } }]);
  });

  test("payment records cannot be changed or removed", async () => {
    for (const sql of [
      "update app.tenders set amount_minor = 1",
      "delete from app.tenders",
      "truncate app.tenders cascade",
    ]) {
      await expect(db.query(sql), sql).rejects.toThrow(/cannot be changed/);
    }
  });
});

describe("tables", () => {
  test("a bill moves to a free table, and its tickets follow", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    const taken = nextTable();
    await send([line(dishes.plain)], { p_table_id: taken });
    const seen = await bill(id);
    const move = (p_table_id: string | null, p_version = seen.version) =>
      rpc("move_bill", server.token, { p_bill_id: id, p_version, p_table_id });
    expect((await move(taken)).body.message).toMatch(/already has an open bill/);
    expect((await move(null)).body.code).toBe("invalid");
    expect((await move(nextTable(), 0)).body.code).toBe("changed_elsewhere");
    expect((await move(place.tables[`T${seat}`]!)).status).toBe(204);
    expect((await ticket(seen.orders[0].id)).table).toBe(`T${seat}`);
  });

  test("closing the bill finishes the booking that sat there", async () => {
    const shop = await newRestaurant(db, { A1: [1, 4] }, { hours: [0, 1440] });
    const menu = await openKitchen(db, shop);
    const boss = await newPerson("boss");
    await hire(db, boss, "manager", shop.slug);
    const walkIn = await rpc("add_reservation", boss.token, {
      p_location_id: shop.id,
      p_starts_at: null,
      p_guests: 3,
      p_name: null,
      p_email: null,
      p_phone: null,
      p_note: null,
      p_table_ids: [shop.tables.A1],
      p_walk_in: true,
      p_key: randomUUID(),
    });
    expect(walkIn.status).toBe(200);
    const lines = [line(menu.plain)];
    const quote = (
      await rpc("quote_till_order", boss.token, { p_location_id: shop.id, p_lines: lines })
    ).body.quote;
    const sent = await rpc("send_till_order", boss.token, {
      p_location_id: shop.id,
      p_bill_id: null,
      p_table_id: shop.tables.A1,
      p_guests: null,
      p_name: null,
      p_ready_minutes: null,
      p_lines: lines,
      p_quote: quote,
      p_note: null,
      p_key: randomUUID(),
    });
    const seen = await bill(sent.body, boss);
    expect(seen.guests).toBe(3);
    for (const [version, status] of [
      [2, "preparing"],
      [3, "ready"],
      [4, "served"],
    ] as const) {
      await set(boss, seen.orders[0].id, version, status);
    }
    await pay(sent.body, seen.version, 1000, {}, boss);
    // A guest at the table sends one more order, so the visit is not over.
    const late = (
      await order(shop.id, lines, { p_table: await tableCode(db, shop.tables.A1!), p_email: null })
    ).body;
    const now = await bill(sent.body, boss);
    const end = () =>
      rpc("close_bill", boss.token, { p_bill_id: sent.body, p_version: now.version });
    expect((await end()).body.message).toMatch(/waits for an answer/);
    await set(boss, late.id, 1, "rejected", "Last orders were at ten");
    expect((await end()).status).toBe(204);
    const { rows } = await db.query("select status from app.reservations where id = $1", [
      walkIn.body,
    ]);
    expect(rows).toEqual([{ status: "completed" }]);
  });
});

describe("the kitchen", () => {
  test("cooks tick dishes, and a ready ticket has them all", async () => {
    const id = (await send([line(dishes.plain), line(dishes.odd)], { p_table_id: nextTable() }))
      .body;
    const [made] = (await bill(id)).orders;
    const mark = (lineId: string, p_done: boolean, who = kitchen) =>
      rpc("mark_dish", who.token, { p_line_id: lineId, p_done });
    const { lines } = await ticket(made.id);
    expect((await mark(lines[0].id, true, server)).status).toBe(403);
    expect((await mark(lines[0].id, true)).status).toBe(204);
    expect((await ticket(made.id)).lines.map((item: any) => item.done)).toEqual([true, false]);
    expect((await mark(lines[0].id, false)).status).toBe(204);
    await set(kitchen, made.id, 2, "preparing");
    await set(kitchen, made.id, 3, "ready");
    const ready = await ticket(made.id);
    expect(ready.lines.every((item: any) => item.done)).toBe(true);
    expect(Date.parse(ready.readyAt)).toBeGreaterThanOrEqual(Date.parse(ready.startedAt));
    expect((await mark(lines[0].id, false)).body.code).toBe("not_allowed");
    await set(server, made.id, 4, "served");
    expect((await ticket(made.id)).handedAt).not.toBeNull();
    await db.query(
      "update app.kitchen_tickets set handed_at = now() - interval '31 minutes' where order_id = $1",
      [made.id],
    );
    expect(await ticket(made.id)).toBeUndefined();
  });

  test("a cancelled ticket stays until the kitchen has seen it", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    const [made] = (await bill(id)).orders;
    const dismiss = (who = kitchen) => rpc("dismiss_ticket", who.token, { p_order_id: made.id });
    expect((await dismiss()).body.code).toBe("not_allowed");
    await set(server, made.id, 2, "cancelled", "Guest left");
    expect((await ticket(made.id)).status).toBe("cancelled");
    expect(await bill(id)).toMatchObject({ total: 0, due: 0 });
    expect((await dismiss(server)).status).toBe(403);
    expect((await dismiss()).status).toBe(204);
    expect(await ticket(made.id)).toBeUndefined();
    // Nothing is due, so the empty bill can close.
    expect((await close(id)).status).toBe(204);
  });
});

describe("who may do what", () => {
  test("each tool answers only its roles and its own restaurant", async () => {
    const id = (await send([line(dishes.plain)], { p_table_id: nextTable() })).body;
    const seen = await bill(id);
    await pay(id, seen.version, 100);
    const [payment] = (await bill(id)).payments;
    const [item] = seen.orders[0].lines;
    const here = { p_location_id: place.id };
    const calls: [string, Record<string, unknown>, Person[], Person[]][] = [
      ["get_till", here, [server, cashier, manager], [kitchen]],
      ["get_till_menu", here, [server, cashier], [kitchen]],
      ["get_bill", { p_bill_id: id }, [server, cashier], [kitchen]],
      ["list_tickets", here, [server, kitchen], [cashier]],
    ];
    for (const [name, args, yes, no] of calls) {
      for (const who of yes) expect((await rpc(name, who.token, args)).status, name).toBe(200);
      for (const who of no) expect((await rpc(name, who.token, args)).status, name).toBe(403);
      expect((await rpc(name, paris.token, args)).status, name).toBe(404);
      expect((await rpc(name, null, args)).status, name).toBe(401);
      expect((await rpc(name, (await newVisitor()).token, args)).status, name).toBe(404);
    }
    const { version } = await bill(id);
    expect((await pay(id, version, 100, {}, server)).status).toBe(403);
    expect((await close(id, server)).status).toBe(403);
    expect((await pay(id, version, 100, {}, paris)).status).toBe(404);
    expect((await refund(payment.id, 1, "No", paris)).status).toBe(404);
    expect((await send([line(dishes.plain)], { p_bill_id: id, p_quote: "x" }, paris)).status).toBe(
      404,
    );
    expect((await rpc("mark_dish", paris.token, { p_line_id: item.id, p_done: true })).status).toBe(
      404,
    );
    expect(
      (await rpc("dismiss_ticket", paris.token, { p_order_id: seen.orders[0].id })).status,
    ).toBe(404);
  });
});

test("a demo has a table that is being cooked for, and its data goes with it", async () => {
  const visitor = await newVisitor();
  const started = await rpc("start_demo", visitor.token, {});
  expect(started.status).toBe(200);
  const { rows } = await db.query(
    `select m.org_id, l.id from app.memberships m join app.locations l on l.org_id = m.org_id
     where m.user_id = $1 and l.slug = 'london'`,
    [visitor.id],
  );
  const { id, org_id } = rows[0];
  const till = (await rpc("get_till", visitor.token, { p_location_id: id })).body;
  expect(till.open).toHaveLength(1);
  const [open] = till.open;
  const seen = (await rpc("get_bill", visitor.token, { p_bill_id: open.id })).body;
  await rpc("add_payment", visitor.token, {
    p_bill_id: open.id,
    p_version: seen.version,
    p_method: "card",
    p_amount: seen.orders[0].lines[0].due,
    p_received: null,
    p_items: [seen.orders[0].lines[0].id],
    p_key: randomUUID(),
  });
  const paid = (await rpc("get_bill", visitor.token, { p_bill_id: open.id })).body;
  expect(
    (await refund(paid.payments[0].id, 100, "Test", { token: visitor.token } as Person)).status,
  ).toBe(204);
  expect((await rpc("end_demo", visitor.token, {})).status).toBeLessThan(300);
  const left = await db.query(
    `select (select count(*) from app.bills where org_id = $1) + (select count(*) from app.tenders where org_id = $1)
       + (select count(*) from app.kitchen_tickets where org_id = $1) as n`,
    [org_id],
  );
  expect(Number(left.rows[0].n)).toBe(0);
});
