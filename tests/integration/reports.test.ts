/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the assertions */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  type Dishes,
  newRestaurant,
  openKitchen,
  retire,
  type TestRestaurant,
} from "./booking-support";
import {
  fromAddress,
  hire,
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
let manager: Person;
let server: Person;

/** Two tables that are open from 12:00 to 24:00, so 1,440 table minutes a day. */
const TABLES: Record<string, [number, number]> = { T1: [1, 4], T2: [1, 2] };
beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(db, TABLES);
  dishes = await openKitchen(db, place);
  [manager, server] = (await Promise.all(["manager", "server"].map(newPerson))) as [Person, Person];
  await hire(db, manager, "manager", place.slug);
  await hire(db, server, "server", place.slug);
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

const report = async (from: string, to = from, more: object = {}, person = manager) =>
  rpc("get_report", person.token, { p_from: from, p_to: to, p_location_id: place.id, ...more });
const totals = async (from: string, to = from) => (await report(from, to)).body.totals;

/** Times are written as the restaurant's clock shows them. */
async function visit(
  at: string,
  { status = "completed", guests = 2, minutes = 120, tables = ["T1"], where = place } = {},
): Promise<string> {
  const { rows } = await db.query(
    `with place as (select * from app.locations where id = $1),
      contact as (insert into app.guest_contacts (org_id, name, erase_after)
        select org_id, 'Test Guest', now() + interval '1 day' from place returning id),
      booking as (insert into app.reservations (org_id, location_id, contact_id, reference, source, status, party_size,
        starts_at, ends_at, free_at, time_zone, change_until, expires_at)
        select org_id, place.id, contact.id, private.new_reference(), 'staff', $3::app.reservation_status, $4::smallint, s, s + make_interval(mins => $5),
          s + make_interval(mins => $5 + 15), time_zone, s, case when $3::text = 'pending_request' then s end::timestamptz
        from place, contact, lateral (select $2::timestamp at time zone time_zone as s) t returning *)
     select id from booking`,
    [where.id, at, status, guests, minutes],
  );
  await sit(rows[0].id, tables, where);
  return rows[0].id;
}
const sit = (booking: string, tables: string[], where = place) =>
  db.query(
    `insert into app.table_occupancy (org_id, location_id, table_id, reservation_id, span, active)
     select r.org_id, r.location_id, t, r.id, tstzrange(r.starts_at, r.free_at), false
     from app.reservations r, unnest($2::uuid[]) t where r.id = $1`,
    [booking, tables.map((code) => where.tables[code])],
  );
async function ordered(
  at: string,
  total: number,
  { status = "completed", channel = "staff", name = "Plain dish", quantity = 1 } = {},
): Promise<string> {
  const { rows } = await db.query(
    `with place as (select * from app.locations where id = $1),
      made as (insert into app.orders (org_id, location_id, reference, channel, mode, status, time_zone, menu_version,
        currency, tax_rate, subtotal_minor, tax_minor, total_minor, created_at)
        select org_id, id, private.new_reference(), $4, 'dine_in', $5::app.order_status, time_zone, 1, currency, 2000, $3::integer, 0, $3::integer,
          $2::timestamp at time zone time_zone from place returning *),
      item as (insert into app.order_items (org_id, location_id, order_id, position, menu_item_id, code, name, quantity,
        unit_minor, line_minor, tax_minor)
        select org_id, location_id, id, 0, $6, 'A01', $7, $8::smallint, $3::integer / $8::integer, $3::integer, 0 from made)
     select id from made`,
    [place.id, at, total, channel, status, dishes.plain, name, quantity],
  );
  return rows[0].id;
}
async function paid(
  at: string,
  amount: number,
  { method = "card", refundOf = null as string | null, payment = null as string | null } = {},
): Promise<string> {
  const { rows } = await db.query(
    `with place as (select * from app.locations where id = $1),
      bill as (insert into app.bills (org_id, location_id, currency, opened_at, closed_at)
        select org_id, id, currency, now(), now() from place returning *)
     insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, refund_of, reason, payment_id, key_hash, created_at)
     select b.org_id, b.location_id, b.id, case when $5::uuid is null then 'payment' else 'refund' end, $4, $3, $5,
       case when $5::uuid is not null then 'Cold food' end, $6, decode(md5($7), 'hex'),
       $2::timestamp at time zone p.time_zone from bill b, place p returning id`,
    [place.id, at, amount, method, refundOf, payment, randomUUID()],
  );
  return rows[0].id;
}

test("bookings, guests, cancellations and no-shows are counted on the day of the visit", async () => {
  await visit("2026-03-10 00:00", { guests: 1, tables: ["T2"] });
  await visit("2026-03-10 19:00", { guests: 4 });
  await visit("2026-03-10 19:00", { guests: 2, status: "confirmed", tables: ["T2"] });
  await visit("2026-03-10 13:00", { guests: 3, status: "cancelled" });
  await visit("2026-03-10 13:00", { guests: 2, status: "no_show", tables: ["T2"] });
  await visit("2026-03-10 15:00", { guests: 2, status: "expired", tables: ["T2"] });
  await visit("2026-03-10 16:30", { guests: 2, status: "pending_request", tables: ["T2"] });
  // One minute before and after the local day. In UTC, the first of these is on the same day.
  await visit("2026-03-09 23:59", { guests: 7 });
  await visit("2026-03-11 00:00", { guests: 5 });

  const { status, body } = await report("2026-03-10");
  expect(status).toBe(200);
  expect(body.totals).toMatchObject({ bookings: 3, guests: 7, cancelled: 1, missed: 1 });
  expect(body.totals.cancelRate).toBe(0.2);
  expect(body.peak).toEqual([
    { weekday: 2, hour: 0, guests: 1 },
    { weekday: 2, hour: 19, guests: 6 },
  ]);
  const week = (await report("2026-03-08", "2026-03-12")).body;
  expect(week.days.map((d: any) => [d.day, d.guests])).toEqual([
    ["2026-03-08", 0],
    ["2026-03-09", 7],
    ["2026-03-10", 7],
    ["2026-03-11", 5],
    ["2026-03-12", 0],
  ]);
  expect(week.totals.guests).toBe(19);
});

test("table use is the booked time divided by the time the tables could be used", async () => {
  await visit("2026-03-17 18:00");
  await visit("2026-03-17 18:00", { status: "cancelled", tables: ["T2"] });
  await visit("2026-03-17 21:00", { status: "no_show", tables: ["T2"] });
  expect((await totals("2026-03-17")).occupancy).toBe(0.0833); // 120 of 1,440 minutes

  // Two tables for one group count twice. The part before opening does not count.
  await visit("2026-03-18 11:00", { tables: ["T1", "T2"], guests: 6 });
  expect((await totals("2026-03-18")).occupancy).toBe(0.0833); // 2 times 60 minutes

  // A booking that moved to another table counts only there.
  const moved = await visit("2026-03-19 18:00");
  await db.query("select pg_sleep(0.01)");
  await sit(moved, ["T2"]);
  expect((await totals("2026-03-19")).occupancy).toBe(0.0833);

  // Three days: the days are added up before dividing.
  expect((await totals("2026-03-17", "2026-03-20")).occupancy).toBe(0.0625);
});

test("closed hours and blocked tables are left out, and no open hours give no number", async () => {
  const close = (from: string, to: string) =>
    db.query(
      `insert into app.closures (org_id, location_id, span, reason) select org_id, id,
         tstzrange($2::timestamp at time zone time_zone, $3::timestamp at time zone time_zone), 'Repairs'
       from app.locations where id = $1`,
      [place.id, from, to],
    );
  await visit("2026-03-24 20:00");
  await close("2026-03-24 12:00", "2026-03-24 18:00");
  expect((await totals("2026-03-24")).occupancy).toBe(0.1667); // 120 of 720
  await db.query(
    `with b as (insert into app.table_blocks (org_id, location_id, span, reason) select org_id, id,
       tstzrange('2026-03-24 18:00'::timestamp at time zone time_zone, '2026-03-25 00:00'::timestamp at time zone time_zone),
       'Broken leg' from app.locations where id = $1 returning *)
     insert into app.table_occupancy (org_id, location_id, table_id, block_id, span)
     select org_id, location_id, $2, id, span from b`,
    [place.id, place.tables.T2],
  );
  expect((await totals("2026-03-24")).occupancy).toBe(0.3333); // 120 of 360

  await close("2026-03-26 00:00", "2026-03-27 00:00");
  const closed = await totals("2026-03-26");
  expect(closed.occupancy).toBeNull();
  expect(closed.cancelRate).toBeNull();
  expect(closed.average).toBeNull();
});

test("the days on which the clocks change have 23 and 25 hours", async () => {
  const always = await newRestaurant(db, { T1: [1, 2] }, { hours: [0, 1440] });
  await db.query(
    `insert into app.location_memberships (org_id, membership_id, location_id, role)
     select org_id, id, $2, 'manager' from app.memberships where user_id = $1`,
    [manager.id, always.id],
  );
  for (const [day, minutes] of [
    ["2026-03-29", 1380],
    ["2026-03-30", 1440],
    ["2026-10-25", 1500],
  ] as const) {
    await visit(`${day} 12:00`, { where: always });
    await visit(`${day} 23:30`, { where: always, minutes: 30 });
    const { body } = await report(day, day, { p_location_id: always.id });
    expect(body.totals.occupancy, day).toBe(Number((150 / minutes).toFixed(4)));
    expect(body.totals.bookings).toBe(2);
  }
});

test("money is what was paid and given back, on the day it happened, and nothing counts twice", async () => {
  const card = await paid("2026-04-07 21:00", 5000);
  await paid("2026-04-07 23:59", 1000, { method: "cash" });
  await paid("2026-04-08 10:00", 2000, { refundOf: card });

  // An online payment is captured, moves to the bill, and part of it is given back.
  const booking = await visit("2026-04-07 19:00");
  const { rows } = await db.query(
    `with p as (insert into app.payments (org_id, location_id, reservation_id, method, amount_minor, currency, status)
       select org_id, id, $2, 'simulated', 3000, currency, 'paid' from app.locations where id = $1 returning *),
     e as (insert into app.payment_events (org_id, location_id, payment_id, kind, amount_minor, reason, key_hash, created_at)
       select p.org_id, p.location_id, p.id, x.kind, x.amount, 'Test', decode(md5(p.id || x.kind), 'hex'),
         x.at::timestamp at time zone 'Europe/Paris'
       from p, (values ('captured', 3000, '2026-04-07 12:00'), ('refunded', 500, '2026-04-08 12:00')) x (kind, amount, at))
     select id from p`,
    [place.id, booking],
  );
  await paid("2026-04-07 21:00", 3000, { method: "deposit", payment: rows[0].id });

  const { body } = await report("2026-04-07", "2026-04-08");
  expect(body.days.map((d: any) => [d.taken, d.returned])).toEqual([
    [9000, 0],
    [0, 2500],
  ]);
  expect(body.totals).toMatchObject({ taken: 9000, returned: 2500 });
  expect(body.methods).toEqual([
    { method: "card", taken: 5000, returned: 2000 },
    { method: "online", taken: 3000, returned: 500 },
    { method: "cash", taken: 1000, returned: 0 },
  ]);
});

test("orders, the average and the dishes leave out what was cancelled", async () => {
  await ordered("2026-04-14 19:00", 2000, { quantity: 2 });
  await ordered("2026-04-14 19:30", 1001, { channel: "table", name: "Odd dish" });
  await ordered("2026-04-14 20:00", 9000, { status: "preparing", channel: "table" });
  await ordered("2026-04-14 20:00", 7000, { status: "cancelled" });
  await ordered("2026-04-14 20:00", 7000, { status: "rejected" });
  const { body } = await report("2026-04-14");
  expect(body.totals).toMatchObject({ orders: 3, ordersCancelled: 2, finished: 2, average: 1501 });
  expect(body.channels).toEqual([
    { channel: "table", orders: 2 },
    { channel: "staff", orders: 1 },
  ]);
  expect(body.dishes).toEqual([
    { name: "Plain dish", quantity: 3, amount: 11000 },
    { name: "Odd dish", quantity: 1, amount: 1001 },
  ]);
});

test("waste and low stock are listed, and the files are safe to open", async () => {
  const add = (name: string, balance: number, threshold: number) =>
    db.query(
      `with i as (insert into app.ingredients (org_id, location_id, name, unit, balance, threshold)
         select org_id, id, $2, 'g', $3::numeric, $4 from app.locations where id = $1 returning *)
       insert into app.stock_movements (org_id, location_id, ingredient_id, kind, quantity, balance_after, reason, created_at)
       select org_id, location_id, id, kind, quantity, after, 'Test', '2026-04-21 12:00+02' from i, (values
         ('count', $3::numeric + 250, $3::numeric + 250), ('waste', -250, $3::numeric)) x (kind, quantity, after)
       where $3::numeric > 0`,
      [place.id, name, balance, threshold],
    );
  await add("=HYPERLINK(1)", 0, 100);
  await add(' "Quoted", with a comma', 1000, 100);
  await add("+Salt", 900, 100);
  await add("\n-1+1", 900, 100);
  const { body } = await report("2026-04-21");
  expect(body.stock.map((s: any) => [s.name, s.wasted, s.low])).toEqual(
    expect.arrayContaining([
      ["=HYPERLINK(1)", 0, true],
      ["+Salt", 250, false],
    ]),
  );
  await ordered("2026-04-21 19:00", 1000, { name: "\t@SUM(A1)" });

  const file = (table: string, person = manager) =>
    rpc("export_report", person.token, {
      p_table: table,
      p_from: "2026-04-21",
      p_to: "2026-04-21",
      p_location_id: place.id,
    });
  const stock = (await file("stock")).body as string;
  expect(stock).toContain(`"Testville","'=HYPERLINK(1)","g",0,0,0,0.000,yes\r\n`);
  expect(stock).toContain(`"'+Salt"`);
  expect(stock).toContain(`"'\n-1+1"`);
  expect(stock).toContain(`" ""Quoted"", with a comma"`);
  expect((await file("dishes")).body).toBe(
    `Dish,Sold,Currency,Amount after discounts\r\n"'\t@SUM(A1)",1,EUR,10.00\r\n`,
  );
  const days = ((await file("days")).body as string).split("\r\n");
  expect(days[0]).not.toMatch(/name|email|phone/i);
  expect(days[1]).toBe(
    `2026-04-21,"Testville","Europe/Paris",0,0,0,0,0,1440,1,0,1,EUR,10.00,0.00,0.00`,
  );
  expect(days).toHaveLength(3);

  const { rows } = await db.query(
    `select actor_user_id, summary from app.audit_events where location_id = $1 and action = 'report.exported' order by id`,
    [place.id],
  );
  expect(rows).toHaveLength(3);
  expect(rows[0]).toEqual({
    actor_user_id: manager.id,
    summary: { table: "stock", from: "2026-04-21", to: "2026-04-21" },
  });
  expect((await file("guests")).body.code).toBe("invalid");
  expect((await file("days", server)).status).toBe(403);
});

test("only people with the right see numbers, and only of their own restaurants", async () => {
  const other = await newRestaurant(db, { T1: [1, 2] });
  await visit("2026-05-05 19:00", { where: other, guests: 2 });
  await visit("2026-05-05 19:00", { guests: 3 });
  const day = "2026-05-05";
  expect((await report(day, day, {}, server)).status).toBe(403);
  expect((await report(day, day, { p_location_id: other.id })).status).toBe(404);
  const visitor = await newVisitor();
  for (const body of [{ p_location_id: place.id }, { p_currency: "EUR" }]) {
    const params = { p_from: day, p_to: day, ...body };
    expect((await rpc("get_report", visitor.token, params)).status).toBe(404);
    expect((await rpc("get_report", null, params)).status).toBe(401);
    expect((await rpc("export_report", null, { p_table: "days", ...params })).status).toBe(401);
  }
  // "All in euros" means all of this manager's restaurants.
  const all = (
    await rpc("get_report", manager.token, { p_from: day, p_to: day, p_currency: "EUR" })
  ).body;
  expect(all.totals.guests).toBe(3);
  expect(all.places.map((p: any) => p.locationId)).not.toContain(other.id);
  expect(
    (await rpc("get_report", manager.token, { p_from: day, p_to: day, p_currency: "GBP" })).status,
  ).toBe(404);
});

test("a report has one currency and a sensible period", async () => {
  const ask = (body: Record<string, unknown>) => rpc("get_report", manager.token, body);
  const day = "2026-05-05";
  for (const body of [
    { p_from: day, p_to: day },
    { p_from: day, p_to: day, p_currency: "USD" },
    { p_from: day, p_to: "2026-05-04", p_location_id: place.id },
    { p_from: "2026-01-01", p_to: "2026-04-03", p_location_id: place.id },
    { p_from: "1999-01-01", p_to: "1999-01-02", p_location_id: place.id },
  ]) {
    const { status, body: reply } = await ask(body);
    expect(status, JSON.stringify(body)).toBe(400);
    expect(reply.code).toBe("invalid");
  }
  expect((await report("2026-01-01", "2026-04-02")).body.days).toHaveLength(92);
});

test("a demo starts with four weeks of invented history in two currencies", async () => {
  const visitor = await newVisitor();
  const started = Date.now();
  expect((await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()))).status).toBe(200);
  expect(Date.now() - started).toBeLessThan(8000);
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const params = { p_from: day(28), p_to: day(0) };
  const [pounds, euros] = await Promise.all(
    ["GBP", "EUR"].map(async (p_currency) =>
      rpc("get_report", visitor.token, { ...params, p_currency }),
    ),
  );
  expect(pounds!.body.places.map((p: any) => p.city)).toEqual(["London"]);
  // Restaurants of other tests may be copied too.
  expect(euros!.body.places.map((p: any) => p.city)).toEqual(
    expect.arrayContaining(["Amsterdam", "Paris"]),
  );
  for (const { body } of [pounds!, euros!]) {
    expect(body.totals.guests).toBeGreaterThan(50);
    expect(body.totals.occupancy).toBeGreaterThan(0.05);
    expect(body.totals.occupancy).toBeLessThan(1);
    expect(body.totals.taken).toBe(body.places.reduce((sum: number, p: any) => sum + p.taken, 0));
  }
  expect((await rpc("reset_demo", visitor.token)).status).toBeLessThan(300);
  expect((await rpc("end_demo", visitor.token)).status).toBeLessThan(300);
});
