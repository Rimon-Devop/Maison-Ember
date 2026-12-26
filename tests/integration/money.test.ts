/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the assertions */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  atOnce,
  book,
  dayAhead,
  type Dishes,
  line,
  type Line,
  newRestaurant,
  openKitchen,
  order,
  pickupTimes,
  retire,
  type TestRestaurant,
  times,
} from "./booking-support";
import {
  fromAddress,
  hire,
  newAddress,
  newPerson,
  newVisitor,
  openDatabase,
  type Person,
  type Reply,
  rpc,
} from "./support";

let db: Client;
let place: TestRestaurant;
let other: TestRestaurant;
let dishes: Dishes;
let otherDishes: Dishes;
let manager: Person;
let cashier: Person;
let server: Person;
let paris: Person;
let seat = 0;
const nextTable = () => place.tables[`T${(seat += 1)}`]!;

beforeAll(async () => {
  db = await openDatabase();
  const tables = Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [`T${i + 1}`, [1, 4] as [number, number]]),
  );
  [place, other] = await Promise.all([
    newRestaurant(db, tables, { hours: [0, 1440] }),
    newRestaurant(db, { T1: [1, 4] }, { hours: [0, 1440] }),
  ]);
  dishes = await openKitchen(db, place, { perSlot: 50 });
  otherDishes = await openKitchen(db, other, { perSlot: 50 });
  await db.query("update app.locations set deposit_minor = 500, deposit_from = 3 where id = $1", [
    place.id,
  ]);
  [manager, cashier, server, paris] = (await Promise.all(
    ["manager", "cashier", "server", "paris"].map(newPerson),
  )) as [Person, Person, Person, Person];
  await hire(db, manager, "manager", place.slug);
  await hire(db, cashier, "cashier", place.slug);
  await hire(db, server, "server", place.slug);
  await hire(db, paris, "manager", "paris");
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

const guest = (fn: string, args: Record<string, unknown>) =>
  rpc(fn, null, args, fromAddress(newAddress()));
const payFor = (kind: "order" | "reservation", token: string, key = randomUUID()) =>
  guest("pay", { p_token: token, p_kind: kind, p_key: key });
const check = (kind: "order" | "reservation", token: string) =>
  guest("check_payment", { p_token: token, p_kind: kind });
const fields = (reply: Reply) => JSON.parse(reply.body.details).fieldErrors;

/** A pickup order of the given lines, two days ahead. */
let slot = 0;
async function pickup(lines: Line[], more: Record<string, unknown> = {}, at = place) {
  const free = (await pickupTimes(at.id, dayAhead(2))).times;
  const reply = await order(
    at.id,
    lines,
    { p_pickup_at: free[(slot += 1) % free.length]!.startsAt, ...more },
    null,
  );
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body as any;
}
async function booking(guests: number, day = 20) {
  const free = (await times(place.id, dayAhead(day), guests)).times.filter((t) => t.available);
  const reply = await book(place.id, free[Math.floor(free.length / 2)]!.startsAt, guests);
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body as any;
}
const act = (token: string, id: string, version: number, status: string) =>
  rpc("set_order_status", token, {
    p_order_id: id,
    p_version: version,
    p_status: status,
    p_reason: ["rejected", "cancelled"].includes(status) ? "Test" : null,
  });
const bill = async (id: string) =>
  (await rpc("get_bill", manager.token, { p_bill_id: id })).body as any;
const billOf = async (orderId: string) =>
  bill((await db.query("select bill_id from app.orders where id = $1", [orderId])).rows[0].bill_id);
async function voucher(amount: number, at = place) {
  const reply = await rpc("issue_voucher", manager.token, {
    p_location_id: at.id,
    p_amount: amount,
    p_last_day: dayAhead(300),
    p_note: null,
    p_key: randomUUID(),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body as { id: string; code: string };
}
const balance = async (id: string) =>
  (await db.query("select balance_minor b from app.vouchers where id = $1", [id])).rows[0].b;
const redeem = (token: string, code: string, key = randomUUID()) =>
  guest("pay_with_voucher", { p_token: token, p_code: code, p_key: key });
const tender = (id: string, version: number, method: string, amount: number, more = {}) =>
  rpc("add_payment", cashier.token, {
    p_bill_id: id,
    p_version: version,
    p_method: method,
    p_amount: amount,
    p_received: null,
    p_items: null,
    p_key: randomUUID(),
    ...more,
  });
const refund = (payment: string, amount: number, key = randomUUID(), who = manager) =>
  rpc("refund_payment", who.token, {
    p_payment_id: payment,
    p_amount: amount,
    p_reason: "Test",
    p_key: key,
  });
const offer = (more: Record<string, unknown> = {}, at = place, who = manager) =>
  rpc("save_offer", who.token, {
    p_location_id: at.id,
    p_offer_id: null,
    p_version: null,
    p_code: `T${randomUUID().slice(0, 8)}`,
    p_name: "Test offer",
    p_rate: 1000,
    p_channels: ["online", "table", "staff"],
    p_dishes: [],
    p_first_day: dayAhead(0),
    p_last_day: dayAhead(10),
    p_max_uses: null,
    p_listed: false,
    p_active: true,
    ...more,
  });
const quoteWith = (code: string, lines: Line[], atTable = false) =>
  guest("quote_order", {
    p_location_id: place.id,
    p_lines: lines,
    p_at_table: atTable,
    p_code: code,
  });
/** Every voucher equals the sum of its ledger, and nothing was given back beyond what came in. */
async function booksBalance() {
  const { rows } = await db.query(
    `select 'voucher ' || v.id as wrong from app.vouchers v left join app.voucher_movements m on m.voucher_id = v.id
       group by v.id having v.balance_minor <> coalesce(sum(m.amount_minor), 0)
     union all select 'payment ' || p.id from app.payments p where private.payment_left(p.id) < 0
     union all select 'bill ' || b.id from app.bills b, private.bill_sums(b.id) s where s.due < 0 and b.closed_at is null`,
  );
  expect(rows).toEqual([]);
}

describe("deposits", () => {
  test("a larger group keeps its table until the deposit is paid, once", async () => {
    const small = await booking(2);
    expect(small.status).toBe("confirmed");
    expect(small.payments).toEqual([]);

    const held = await booking(3);
    expect(held).toMatchObject({
      status: "held",
      currency: "EUR",
      canChange: false,
      payments: [{ status: "waiting", amount: 1500, refunded: 0 }],
    });
    expect(new Date(held.expiresAt).getTime()).toBeLessThan(Date.now() + 11 * 60_000);
    const key = randomUUID();
    const replies = await Promise.all([1, 2, 3].map(() => payFor("reservation", held.token, key)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(replies[2]!.body).toMatchObject({ status: "confirmed", payments: [{ status: "paid" }] });
    expect((await payFor("reservation", held.token)).body.code).toBe("not_allowed");
    const { rows } = await db.query(
      `select count(*)::int n, sum(e.amount_minor)::int total from app.payment_events e
       join app.payments p on p.id = e.payment_id where p.reservation_id = $1`,
      [held.id],
    );
    expect(rows[0]).toEqual({ n: 1, total: 1500 });
  });

  test("cancelling gives the deposit back, and a no-show does not", async () => {
    const paid = (await payFor("reservation", (await booking(4)).token)).body as any;
    const link = await booking(4);
    const second = (await payFor("reservation", link.token)).body as any;
    const cancelled = await guest("cancel_booking", {
      p_token: link.token,
      p_version: second.version,
    });
    expect(cancelled.body).toMatchObject({
      status: "cancelled",
      payments: [{ status: "paid", amount: 2000, refunded: 2000 }],
    });
    await db.query(
      `update app.reservations set starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour',
         free_at = now() + interval '1 hour' where id = $1`,
      [paid.id],
    );
    const missed = await rpc("set_reservation_status", manager.token, {
      p_reservation_id: paid.id,
      p_version: paid.version,
      p_status: "no_show",
      p_reason: null,
    });
    expect(missed.status).toBe(204);
    const { rows } = await db.query(
      "select private.payment_left(id) kept from app.payments where reservation_id = $1",
      [paid.id],
    );
    expect(rows[0].kept).toBe(2000);
  });

  test("a payment that comes after the hold has ended is given back and confirms nothing", async () => {
    const held = await booking(3);
    // The provider took the request and stayed silent.
    await db.query(
      `with p as (update app.payments set status = 'processing' where reservation_id = $1 returning *)
       insert into app.payment_attempts (org_id, location_id, payment_id, key_hash, answers_at)
       select org_id, location_id, id, sha256(id::text::bytea), now() from p`,
      [held.id],
    );
    await db.query(
      "update app.reservations set expires_at = now() - interval '1 second' where id = $1",
      [held.id],
    );
    // Someone else can have the table now.
    expect((await book(place.id, held.startsAt, 3)).status).toBe(200);
    await db.query("select private.read_all_answers()");
    await db.query("select private.read_all_answers()");
    expect((await check("reservation", held.token)).body).toMatchObject({
      status: "expired",
      payments: [{ status: "paid", amount: 1500, refunded: 1500 }],
    });
    expect((await payFor("reservation", held.token)).body.code).toBe("not_allowed");
  });

  test("a hold that nobody pays ends by itself", async () => {
    const held = await booking(3);
    await db.query(
      "update app.reservations set expires_at = now() - interval '1 second' where id = $1",
      [held.id],
    );
    await db.query("select private.expire_all_holds()");
    expect((await check("reservation", held.token)).body).toMatchObject({
      status: "expired",
      payments: [{ status: "expired", refunded: 0 }],
    });
  });

  test("a booking cannot grow past its deposit", async () => {
    const small = await booking(2);
    const move = await guest("move_booking", {
      p_token: small.token,
      p_version: small.version,
      p_starts_at: small.startsAt,
      p_guests: 4,
    });
    expect(fields(move)).toEqual({
      guests: "This many guests need a higher deposit. Make a new booking instead.",
    });
  });

  test("the deposit pays part of the bill, and the rest goes back when the visit ends", async () => {
    const held = await booking(4);
    const paid = (await payFor("reservation", held.token)).body as any;
    await db.query(
      `update app.reservations set starts_at = now() - interval '5 minutes', ends_at = now() + interval '1 hour',
         free_at = now() + interval '1 hour' where id = $1`,
      [paid.id],
    );
    await db.query(
      `update app.table_occupancy set span = tstzrange(now() - interval '5 minutes', now() + interval '1 hour')
       where reservation_id = $1 and active`,
      [paid.id],
    );
    await rpc("set_reservation_status", manager.token, {
      p_reservation_id: paid.id,
      p_version: paid.version,
      p_status: "seated",
      p_reason: null,
    });
    const table = (
      await db.query("select table_id t from app.table_occupancy where reservation_id = $1", [
        paid.id,
      ])
    ).rows[0].t;
    const id = await till([line(dishes.plain, 1)], { p_table_id: table });
    let now = await bill(id);
    expect(now).toMatchObject({ due: 1000, deposit: 2000 });
    expect((await tender(id, now.version, "deposit", 1001)).body.code).toBe("invalid");
    expect((await tender(id, now.version, "deposit", 600)).status).toBe(204);
    now = await bill(id);
    expect(now).toMatchObject({ due: 400, deposit: 1400 });
    await tender(id, now.version, "deposit", 400);
    await finish(id);
    const { rows } = await db.query(
      `select private.payment_left(p.id) left_over, sum(e.amount_minor) filter (where e.kind = 'refunded')::int back
       from app.payments p join app.payment_events e on e.payment_id = p.id where p.reservation_id = $1 group by p.id`,
      [paid.id],
    );
    expect(rows[0]).toEqual({ left_over: 0, back: 1000 });
  });
});

/** Sends an order from the till and returns its bill. */
async function till(lines: Line[], more: Record<string, unknown> = {}, who = server) {
  const priced = await rpc("quote_till_order", who.token, {
    p_location_id: place.id,
    p_lines: lines,
    p_code: more.p_code ?? null,
    p_rate: more.p_rate ?? null,
  });
  const reply = await rpc("send_till_order", who.token, {
    p_location_id: place.id,
    p_bill_id: null,
    p_table_id: null,
    p_guests: null,
    p_name: null,
    p_ready_minutes: null,
    p_lines: lines,
    p_quote: priced.body.quote,
    p_note: null,
    p_key: randomUUID(),
    ...more,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body as unknown as string;
}
/** Cooks and serves everything on a paid bill, then closes it. */
async function finish(id: string) {
  for (const item of (await bill(id)).orders) {
    let version = item.version;
    for (const step of ["preparing", "ready", item.mode === "pickup" ? "collected" : "served"]) {
      expect((await act(manager.token, item.id, version, step)).status).toBe(204);
      version += 1;
    }
  }
  const closed = await rpc("close_bill", cashier.token, {
    p_bill_id: id,
    p_version: (await bill(id)).version,
  });
  expect(closed.status, JSON.stringify(closed.body)).toBe(204);
}

describe("paying an order online", () => {
  test("what a guest paid is on the bill when staff accept", async () => {
    const placed = await pickup([line(dishes.plain, 2)]);
    expect(placed).toMatchObject({ due: 2000, payments: [] });
    const paid = await payFor("order", placed.token);
    expect(paid.body).toMatchObject({ due: 0, payments: [{ status: "paid", amount: 2000 }] });
    expect((await payFor("order", placed.token)).body.code).toBe("not_allowed");
    await act(manager.token, placed.id, paid.body.version, "accepted");
    expect(await billOf(placed.id)).toMatchObject({
      due: 0,
      payments: [{ method: "online", amount: 2000 }],
    });
  });

  test("a refused or cancelled order gives the money back, once", async () => {
    const placed = await pickup([line(dishes.plain)]);
    await payFor("order", placed.token);
    await act(manager.token, placed.id, placed.version, "rejected");
    expect((await check("order", placed.token)).body).toMatchObject({
      status: "rejected",
      due: 0,
      payments: [{ amount: 1000, refunded: 1000 }],
    });
  });

  test("a guest who cancels sees the money go back at once", async () => {
    const placed = await pickup([line(dishes.plain)]);
    await payFor("order", placed.token);
    const reply = await guest("cancel_order", { p_token: placed.token, p_version: placed.version });
    expect(reply.body).toMatchObject({
      status: "cancelled",
      payments: [{ amount: 1000, refunded: 1000 }],
    });
  });

  test("paying after staff accepted joins the bill, unless the till was faster", async () => {
    const first = await pickup([line(dishes.plain)]);
    await act(manager.token, first.id, first.version, "accepted");
    expect((await payFor("order", first.token)).body.due).toBe(0);
    expect((await billOf(first.id)).due).toBe(0);

    const second = await pickup([line(dishes.plain)]);
    await act(manager.token, second.id, second.version, "accepted");
    // The answer is still on its way while the cashier takes cash.
    await db.query(
      `with p as (insert into app.payments (org_id, location_id, order_id, method, amount_minor, currency, status)
         select org_id, location_id, id, 'simulated', total_minor, currency, 'processing' from app.orders where id = $1 returning *)
       insert into app.payment_attempts (org_id, location_id, payment_id, key_hash, answers_at)
       select org_id, location_id, id, sha256(id::text::bytea), now() from p`,
      [second.id],
    );
    expect((await payFor("order", second.token)).status).toBe(409);
  });

  test("an answer that comes after the cashier took the money is given back", async () => {
    const placed = await pickup([line(dishes.plain)]);
    await act(manager.token, placed.id, placed.version, "accepted");
    const open = await billOf(placed.id);
    await db.query(
      `with p as (insert into app.payments (org_id, location_id, order_id, method, amount_minor, currency, status)
         select org_id, location_id, id, 'simulated', total_minor, currency, 'processing' from app.orders where id = $1 returning *)
       insert into app.payment_attempts (org_id, location_id, payment_id, key_hash, answers_at)
       select org_id, location_id, id, sha256(id::text::bytea), now() + interval '1 second' from p`,
      [placed.id],
    );
    expect((await tender(open.id, open.version, "cash", 1000)).status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await check("order", placed.token)).body.payments).toMatchObject([
      { status: "paid", amount: 1000, refunded: 1000 },
    ]);
    expect((await billOf(placed.id)).payments).toHaveLength(1);
  });

  test("other people's links and made-up ones open nothing", async () => {
    const placed = await pickup([line(dishes.plain)]);
    expect((await payFor("reservation", placed.token)).status).toBe(404);
    expect((await payFor("order", "x".repeat(43))).status).toBe(404);
    expect(
      (await guest("pay", { p_token: placed.token, p_kind: "bill", p_key: null })).status,
    ).toBe(400);
  });
});

describe("vouchers", () => {
  test("the code is shown once, repeating shows the same one, and only a hash is kept", async () => {
    const args = {
      p_location_id: place.id,
      p_amount: 5000,
      p_last_day: dayAhead(300),
      p_note: "Prize",
      p_key: randomUUID(),
    };
    const [one, two] = await Promise.all([
      rpc("issue_voucher", manager.token, args),
      rpc("issue_voucher", manager.token, args),
    ]);
    expect(one!.body).toEqual(two!.body);
    const { id, code } = one!.body as any;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{16}$/);
    const { rows } = await db.query(
      `select v::text || coalesce((select string_agg(m::text, '') from app.voucher_movements m where m.voucher_id = v.id), '')
         || coalesce((select string_agg(a::text, '') from app.audit_events a where a.resource_id = v.id), '') as stored
       from app.vouchers v where id = $1`,
      [id],
    );
    expect(rows[0].stored).toContain(code.slice(-4));
    expect(rows[0].stored).not.toContain(code);
    const listed = await rpc("get_offers", manager.token, { p_location_id: place.id });
    expect(JSON.stringify(listed.body)).not.toContain(code);
    for (const bad of [{ p_amount: 99 }, { p_amount: 50001 }, { p_last_day: dayAhead(-1) }]) {
      const reply = await rpc("issue_voucher", manager.token, {
        ...args,
        p_key: randomUUID(),
        ...bad,
      });
      expect(reply.body.code).toBe("invalid");
    }
  });

  test("a voucher pays part of an order, and a refused order gives it back", async () => {
    const { id, code } = await voucher(1500);
    const placed = await pickup([line(dishes.plain, 2)]);
    const typed = `${code.slice(0, 4)}-${code.slice(4, 8)} ${code.slice(8).toLowerCase()}`;
    const key = randomUUID();
    const part = await redeem(placed.token, typed, key);
    expect(part.body).toMatchObject({ due: 500, payments: [{ method: "voucher", amount: 1500 }] });
    expect((await redeem(placed.token, typed, key)).body).toMatchObject({ due: 500 });
    expect(await balance(id)).toBe(0);
    expect((await redeem(placed.token, typed)).body.problem).toBe("This voucher is used up.");
    expect((await payFor("order", placed.token)).body).toMatchObject({ due: 0 });
    await act(manager.token, placed.id, placed.version, "rejected");
    expect(await balance(id)).toBe(1500);
    await booksBalance();
  });

  test("the same voucher at two restaurants at once is spent once", async () => {
    const { id, code } = await voucher(1000);
    const orders = await Promise.all([
      pickup([line(dishes.plain)]),
      pickup([line(otherDishes.plain)], {}, other),
      pickup([line(dishes.plain)]),
      pickup([line(otherDishes.plain)], {}, other),
    ]);
    const replies = await atOnce(
      orders.map(
        ({ token }) =>
          () =>
            redeem(token, code),
      ),
    );
    expect(replies.filter((r) => (r.body as any).due === 0)).toHaveLength(1);
    expect(await balance(id)).toBe(0);
    await booksBalance();
  });

  test("expired, withdrawn, foreign and made-up codes are refused with a reason", async () => {
    const placed = await pickup([line(dishes.plain)]);
    const said = async (code: string) => (await redeem(placed.token, code)).body.problem;
    expect(await said("AAAA-BBBB-CCCC-DDDD")).toMatch(/not a voucher/);
    const old = await voucher(1000);
    await db.query("update app.vouchers set expires_at = now() where id = $1", [old.id]);
    expect(await said(old.code)).toBe("This voucher has expired.");
    const pounds = await voucher(1000);
    await db.query("update app.vouchers set currency = 'GBP' where id = $1", [pounds.id]);
    expect(await said(pounds.code)).toBe("This voucher works only in pounds.");
    const gone = await voucher(1000);
    await rpc("set_voucher", manager.token, {
      p_voucher_id: gone.id,
      p_version: 1,
      p_active: false,
    });
    expect(await said(gone.code)).toBe("This voucher was withdrawn.");
    expect(
      (
        await rpc("set_voucher", manager.token, {
          p_voucher_id: gone.id,
          p_version: 1,
          p_active: true,
        })
      ).body.code,
    ).toBe("changed_elsewhere");
  });

  test("guessing codes from one network stops after 20 tries", async () => {
    const placed = await pickup([line(dishes.plain)]);
    const from = fromAddress(newAddress());
    let last: Reply | undefined;
    for (let n = 0; n < 21; n += 1) {
      last = await rpc(
        "pay_with_voucher",
        null,
        { p_token: placed.token, p_code: "AAAABBBBCCCCDDDD", p_key: randomUUID() },
        from,
      );
    }
    expect(last!.body.problem).toMatch(/Too many codes/);
  });

  test("the till takes a voucher and puts a refund back on it", async () => {
    const { id, code } = await voucher(5000);
    const bad = await rpc("check_voucher", cashier.token, {
      p_location_id: place.id,
      p_code: "nope",
    });
    expect(bad.body.problem).toMatch(/not a voucher/);
    const seen = await rpc("check_voucher", cashier.token, {
      p_location_id: place.id,
      p_code: code,
    });
    expect(seen.body).toEqual({ problem: null, lastFour: code.slice(-4), balance: 5000 });
    const open = await till([line(dishes.plain, 6)], { p_table_id: nextTable() });
    let now = await bill(open);
    const over = await tender(open, now.version, "voucher", 6000, { p_code: code });
    expect(fields(over)).toEqual({ code: "This voucher does not have enough left." });
    expect((await tender(open, now.version, "voucher", 5000, { p_code: code })).status).toBe(204);
    now = await bill(open);
    expect(now).toMatchObject({ due: 1000, payments: [{ voucher: code.slice(-4), left: 5000 }] });
    const key = randomUUID();
    await refund(now.payments[0].id, 2000, key);
    await refund(now.payments[0].id, 2000, key);
    expect(await balance(id)).toBe(2000);
    expect((await refund(now.payments[0].id, 3001)).body.code).toBe("invalid");
    await booksBalance();
  });

  test("an online payment refunded at the till cannot be refunded again", async () => {
    const placed = await pickup([line(dishes.plain)]);
    await payFor("order", placed.token);
    await act(manager.token, placed.id, placed.version, "accepted");
    const { payments } = await billOf(placed.id);
    expect((await refund(payments[0].id, 1000)).status).toBe(204);
    const list = (await rpc("get_payments", manager.token, { p_location_id: place.id }))
      .body as any;
    const row = list.payments.find((p: any) => p.reference === placed.reference);
    expect(row).toMatchObject({ left: 0, status: "paid" });
    const again = await rpc("refund_online_payment", manager.token, {
      p_payment_id: row.id,
      p_amount: 1,
      p_reason: "Again",
      p_key: randomUUID(),
    });
    expect(again.body.code).toBe("invalid");
    await booksBalance();
  });

  test("a guest keeps vouchers in the account, and sees only their own", async () => {
    const { code } = await voucher(1000);
    const [ana, ben] = await Promise.all([newPerson("ana"), newPerson("ben")]);
    for (const person of [ana, ben]) {
      await db.query(
        `insert into app.customers (org_id, user_id) select id, $1 from app.organizations
         where kind = 'portfolio' on conflict do nothing`,
        [person.id],
      );
    }
    const keep = (value: string) =>
      rpc("save_voucher", ana.token, { p_code: value }, fromAddress(newAddress()));
    expect((await keep("wrong")).body.problem).toMatch(/not a voucher/);
    expect((await keep(code)).body.problem).toBeNull();
    expect((await keep(code)).body.problem).toBeNull();
    expect((await rpc("my_vouchers", ana.token, {})).body).toMatchObject([
      { lastFour: code.slice(-4), balance: 1000, uses: [] },
    ]);
    expect((await rpc("my_vouchers", ben.token, {})).body).toEqual([]);
  });
});

describe("offers", () => {
  test("only the chosen dishes get cheaper, to the penny, with the tax inside", async () => {
    await offer({ p_code: "ODDONE", p_dishes: [dishes.odd], p_rate: 1500 });
    const lines = [line(dishes.plain), line(dishes.odd, 3)];
    const { body } = await quoteWith("oddone", lines);
    // 15% of 9.99 is 1.4985.
    expect(body).toMatchObject({
      subtotal: 1999,
      discount: 150,
      total: 1849,
      offer: { code: "ODDONE" },
      offerProblem: null,
    });
    const priced = body as any;
    expect(priced.lines.map((l: any) => l.discount)).toEqual([0, 150]);
    expect(priced.lines.reduce((sum: number, l: any) => sum + l.tax, 0)).toBe(priced.tax);
    expect(priced.tax).toBe(Math.round((1849 * 2000) / 12000));
  });

  test("an order keeps its discount when the offer changes later", async () => {
    const id = (await offer({ p_code: "LASTING" })).body as unknown as string;
    const lines = [line(dishes.plain)];
    const p_quote = (await quoteWith("LASTING", lines)).body.quote;
    const placed = await pickup(lines, { p_code: "LASTING", p_quote });
    expect(placed).toMatchObject({ total: 900, discount: 100, offer: "Test offer", due: 900 });
    await offer({ p_offer_id: id, p_version: 1, p_code: "LASTING", p_rate: 5000, p_name: "New" });
    expect((await check("order", placed.token)).body).toMatchObject({
      total: 900,
      offer: "Test offer",
    });
    // A quote from before the change no longer fits.
    const stale = await order(place.id, lines, {
      p_code: "LASTING",
      p_quote,
      p_pickup_at: placed.pickupAt,
    });
    expect(stale.body.code).toBe("quote_changed");
  });

  test("dates, channels, unknown codes and dishes are checked", async () => {
    const lines = [line(dishes.plain)];
    const said = async (code: string, table = false) =>
      (await quoteWith(code, lines, table)).body.offerProblem;
    expect(await said("NOSUCH")).toMatch(/not an offer/);
    await offer({ p_code: "SOONER", p_first_day: dayAhead(2), p_last_day: dayAhead(3) });
    expect(await said("SOONER")).toMatch(/not started/);
    const old = (await offer({ p_code: "OLDIE" })).body;
    await db.query(
      "update app.promotions set starts_at = now() - interval '2 days', ends_at = now() where id = $1",
      [old],
    );
    expect(await said("OLDIE")).toMatch(/ended/);
    await offer({ p_code: "PICKUP", p_channels: ["online"] });
    expect(await said("PICKUP")).toBeNull();
    expect(await said("PICKUP", true)).toMatch(/not for orders at the table/);
    await offer({ p_code: "STEAKS", p_dishes: [dishes.steak] });
    expect(await said("STEAKS")).toMatch(/No dish/);
    // The price without the offer is still there.
    expect((await quoteWith("STEAKS", lines)).body).toMatchObject({ total: 1000, discount: 0 });
  });

  test("a limited offer is used exactly as often as allowed, and a cancelled order frees it", async () => {
    const id = (await offer({ p_code: "TWOONLY", p_max_uses: 2 })).body;
    const lines = [line(dishes.plain)];
    const p_quote = (await quoteWith("TWOONLY", lines)).body.quote;
    const free = (await pickupTimes(place.id, dayAhead(3))).times[0]!.startsAt;
    const replies = await atOnce(
      Array.from(
        { length: 6 },
        () => () =>
          order(place.id, lines, { p_code: "TWOONLY", p_quote, p_pickup_at: free }) as Promise<any>,
      ),
    );
    const good = replies.filter((r) => r.status === 200);
    expect(good).toHaveLength(2);
    expect(replies.filter((r) => r.body.code === "quote_changed")).toHaveLength(4);
    expect((await quoteWith("TWOONLY", lines)).body.offerProblem).toMatch(/used up/);
    await guest("cancel_order", {
      p_token: good[0].body.token,
      p_version: good[0].body.version,
    });
    expect((await quoteWith("TWOONLY", lines)).body.offerProblem).toBeNull();
    const { rows } = await db.query(
      "select count(*)::int n from app.promotion_uses where promotion_id = $1 and released_at is null",
      [id],
    );
    expect(rows[0].n).toBe(1);
  });

  test("a discount without an offer needs a manager and a reason, and never joins an offer", async () => {
    const lines = [line(dishes.plain)];
    const ask = (who: Person, more: Record<string, unknown>) =>
      rpc("quote_till_order", who.token, {
        p_location_id: place.id,
        p_lines: lines,
        p_code: null,
        p_rate: null,
        ...more,
      });
    expect((await ask(server, { p_rate: 2000 })).status).toBe(403);
    expect((await ask(manager, { p_rate: 10001 })).body.code).toBe("invalid");
    await offer({ p_code: "TILLONE" });
    expect((await ask(manager, { p_rate: 2000, p_code: "TILLONE" })).body.offerProblem).toMatch(
      /cannot be used together/,
    );
    const id = await till(
      lines,
      { p_table_id: nextTable(), p_rate: 10000, p_reason: "Dropped plate" },
      manager,
    );
    expect(await bill(id)).toMatchObject({
      due: 0,
      total: 0,
      discounts: [{ amount: 1000, name: "Dropped plate" }],
    });
    const noReason = await rpc("send_till_order", manager.token, {
      p_location_id: place.id,
      p_bill_id: null,
      p_table_id: nextTable(),
      p_guests: null,
      p_name: null,
      p_ready_minutes: null,
      p_lines: lines,
      p_quote: (await ask(manager, { p_rate: 2000 })).body.quote,
      p_note: null,
      p_key: randomUUID(),
      p_rate: 2000,
    });
    expect(fields(noReason)).toHaveProperty("reason");
    const offered = await till(lines, { p_table_id: nextTable(), p_code: "tillone" });
    expect(await bill(offered)).toMatchObject({ due: 900, discounts: [{ name: "Test offer" }] });
  });
});

describe("rights", () => {
  test("other roles, other restaurants and strangers are kept out", async () => {
    const calls: [string, Record<string, unknown>][] = [
      ["get_offers", { p_location_id: place.id }],
      [
        "issue_voucher",
        {
          p_location_id: place.id,
          p_amount: 1000,
          p_last_day: dayAhead(9),
          p_note: null,
          p_key: randomUUID(),
        },
      ],
      ["save_deposit", { p_location_id: place.id, p_version: 1, p_amount: 0, p_from: 1 }],
    ];
    for (const [fn, args] of calls) {
      expect((await rpc(fn, cashier.token, args)).status, fn).toBe(403);
      expect((await rpc(fn, paris.token, args)).status, fn).toBe(404);
      expect((await rpc(fn, null, args)).status, fn).toBe(401);
    }
    expect((await rpc("get_payments", server.token, { p_location_id: place.id })).status).toBe(403);
    expect((await rpc("get_payments", cashier.token, { p_location_id: place.id })).status).toBe(
      200,
    );
    const { id } = await voucher(1000);
    expect((await rpc("get_voucher", paris.token, { p_voucher_id: id })).status).toBe(404);
    const paid = (await payFor("reservation", (await booking(3)).token)).body as any;
    const back = (who: Person) =>
      rpc("refund_online_payment", who.token, {
        p_payment_id: paid.payments[0].id,
        p_amount: 500,
        p_reason: "Kindness",
        p_key: randomUUID(),
      });
    expect((await back(cashier)).status).toBe(403);
    expect((await back(paris)).status).toBe(404);
    expect((await back(manager)).status).toBe(204);
  });

  test("the public restaurants always get the ordinary answer", async () => {
    const reply = await rpc("set_payment_scenario", manager.token, {
      p_location_id: place.id,
      p_scenario: "declined",
    });
    expect(reply.body.code).toBe("not_allowed");
    // Even if the column were changed, the simulator does not listen to it here.
    await db.query("update app.locations set payment_scenario = 'declined' where id = $1", [
      place.id,
    ]);
    const placed = await pickup([line(dishes.plain)]);
    expect((await payFor("order", placed.token)).body.due).toBe(0);
  });

  test("the ledgers cannot be rewritten", async () => {
    for (const table of ["payment_events", "voucher_movements"]) {
      await expect(db.query(`update app.${table} set amount_minor = 1`)).rejects.toThrow();
      await expect(db.query(`delete from app.${table}`)).rejects.toThrow();
      await expect(db.query(`truncate app.${table}`)).rejects.toThrow();
    }
  });
});

test("in a private demo a payment can fail, wait and stay without an answer", async () => {
  const visitor = await newVisitor();
  const started = await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
  expect(started.status, JSON.stringify(started.body)).toBe(200);
  const { rows } = await db.query(
    `select l.id, l.slug, l.org_id from app.locations l join app.demo_sessions s on s.org_id = l.org_id
     where s.user_id = $1 and l.slug = 'london'`,
    [visitor.id],
  );
  const { id: here, org_id } = rows[0];
  const seen = (await rpc("get_payments", visitor.token, { p_location_id: here })).body as any;
  expect(seen).toMatchObject({ demo: true, scenario: "paid", deposit: 1000, depositFrom: 6 });
  expect(seen.payments).toMatchObject([{ kind: "deposit", status: "paid" }]);
  const sample = (await rpc("get_offers", visitor.token, { p_location_id: here })).body as any;
  expect(sample.offers).toMatchObject([{ code: "EMBER10", uses: 0 }]);
  expect(sample.offers[0].dishes.length).toBeGreaterThan(3);
  expect(sample.vouchers).toMatchObject([{ balance: 5000, currency: "GBP" }]);

  const answer = (p_scenario: string) =>
    rpc("set_payment_scenario", visitor.token, { p_location_id: here, p_scenario });
  const menu = (await rpc("order_menu", visitor.token, { p_location_id: here })).body as any;
  expect(menu.offers).toMatchObject([{ code: "EMBER10" }]);
  const dish = menu.sections.flatMap((s: any) => s.items).find((i: any) => i.choices.length === 0);
  let day = 1;
  let free: any[] = [];
  while (free.length === 0) free = (await pickupTimes(here, dayAhead(day++), visitor.token)).times;
  const placed = (
    await order(here, [line(dish.id)], { p_pickup_at: free[0].startsAt }, visitor.token)
  ).body as any;
  const attempt = () =>
    rpc("pay", visitor.token, { p_token: placed.token, p_kind: "order", p_key: randomUUID() });
  await answer("declined");
  expect((await attempt()).body.payments).toMatchObject([{ status: "waiting", declined: true }]);
  await answer("slow");
  expect((await attempt()).body.payments).toMatchObject([{ status: "processing" }]);
  expect((await attempt()).body.code).toBe("not_allowed");
  await db.query(
    "update app.payment_attempts set answers_at = now() where org_id = $1 and answer = 'none'",
    [org_id],
  );
  const later = await rpc("check_payment", visitor.token, {
    p_token: placed.token,
    p_kind: "order",
  });
  expect(later.body).toMatchObject({ due: 0, payments: [{ status: "paid" }] });

  await db.query(
    "update app.demo_sessions set expires_at = now() - interval '1 minute' where org_id = $1",
    [org_id],
  );
  await db.query("select private.purge_expired_demos()");
  const left = await db.query("select 1 from app.organizations where id = $1", [org_id]);
  expect(left.rows).toEqual([]);
});
