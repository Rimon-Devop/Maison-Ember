/* eslint-disable @typescript-eslint/no-explicit-any -- raw replies are asserted, not used */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  atOnce,
  book,
  dayAhead,
  join,
  newRestaurant,
  overlaps,
  retire,
  times,
} from "./booking-support";
import {
  fromAddress,
  hire,
  locationId,
  newAddress,
  newPerson,
  openDatabase,
  type Person,
  rpc,
} from "./support";

let db: Client;
beforeAll(async () => void (db = await openDatabase()));
afterAll(async () => {
  expect(await overlaps(db)).toBe(0);
  await retire(db);
  await db.end();
});

const day = dayAhead(3);
const slot = async (place: string, label: string, guests = 2, date = day) => {
  const found = (await times(place, date, guests)).times.find((t) => t.label === label);
  if (!found) throw new Error(`No ${label}`);
  return found;
};
const guest = (name: string, args: Record<string, unknown>) =>
  rpc(name, null, args, fromAddress(newAddress()));
const staff = (person: Person, name: string, args: Record<string, unknown>) =>
  rpc(name, person.token, args);
const tablesOf = async (id: string) =>
  (
    await db.query(
      `select t.code from app.table_occupancy o join app.dining_tables t on t.id = o.table_id
       where o.reservation_id = $1 and o.active order by 1`,
      [id],
    )
  ).rows.map((row) => row.code);

describe("booking", () => {
  test("a guest books a real table, and only the link opens it", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const time = await slot(place.id, "19:00");
    expect(time.available).toBe(true);
    const made = await book(place.id, time.startsAt, 2, { p_note: "By the wall\nif possible" });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ status: "confirmed", guests: 2, canChange: true });
    expect(made.body.reference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await tablesOf(made.body.id)).toEqual(["T1"]);
    expect((await guest("open_booking", { p_token: made.body.token })).body).toMatchObject({
      reference: made.body.reference,
      name: "Test Guest",
    });
    for (const wrong of [
      "",
      made.body.reference,
      made.body.token.replace(/^./, "~"),
      randomUUID(),
    ]) {
      expect((await guest("open_booking", { p_token: wrong })).body).toBeNull();
    }
    // The link is stored only as a keyed hash.
    const { rows } = await db.query(
      "select t::text as row from private.guest_access_tokens t where resource_id = $1",
      [made.body.id],
    );
    expect(rows[0].row).not.toContain(made.body.token);
    const queued = await db.query(
      "select topic from app.outbox_events where resource_id = $1 order by id",
      [made.body.id],
    );
    expect(queued.rows.map((row) => row.topic)).toEqual(["booking.confirmed", "booking.reminder"]);
    expect((await slot(place.id, "19:00")).available).toBe(false);
  });

  test("sending the same request twice makes one booking", async () => {
    const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] });
    const { startsAt } = await slot(place.id, "19:00");
    const p_key = randomUUID();
    const replies = await atOnce([1, 2, 3].map(() => () => book(place.id, startsAt, 2, { p_key })));
    expect(new Set(replies.map((reply) => reply.body.id)).size).toBe(1);
    const changed = await book(place.id, startsAt, 1, { p_key });
    expect(changed.body.code).toBe("not_allowed");
    const { rows } = await db.query("select 1 from app.reservations where location_id = $1", [
      place.id,
    ]);
    expect(rows).toHaveLength(1);
  });

  test("bad requests are refused and leave nothing behind", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const { startsAt } = await slot(place.id, "19:00");
    const shift = (minutes: number) =>
      new Date(Date.parse(startsAt) + minutes * 60_000).toISOString();
    const cases: [string, string, number, Record<string, unknown>?][] = [
      ["guests", startsAt, 0],
      ["guests", startsAt, 7],
      ["time", shift(7), 2],
      ["time", shift(-12 * 60), 2],
      ["date", shift(-10 * 1440), 2],
      ["date", shift(60 * 1440), 2],
      ["time", new Date(Date.now() + 60_000).toISOString(), 2],
      ["name", startsAt, 2, { p_name: " " }],
      ["email", startsAt, 2, { p_email: "guest@" }],
      ["phone", startsAt, 2, { p_phone: "call me" }],
      ["note", startsAt, 2, { p_note: "x".repeat(401) }],
      ["agreed", startsAt, 2, { p_agreed: false }],
    ];
    for (const [field, start, guests, more] of cases) {
      const reply = await book(place.id, start, guests, more);
      expect([reply.status, reply.body.code], `${field} ${start}`).toEqual([400, "invalid"]);
      expect(Object.keys(JSON.parse(reply.body.details).fieldErrors)).toContain(field);
    }
    expect((await book(randomUUID(), startsAt, 2)).status).toBe(404);
    const draft = await newRestaurant(db, { T1: [1, 2] }, { published: false });
    expect((await book(draft.id, startsAt, 2)).status).toBe(404);
    const { rows } = await db.query("select 1 from app.reservations where location_id = $1", [
      place.id,
    ]);
    expect(rows).toHaveLength(0);
  });

  test("eight guests race for the last table and exactly one gets it", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const { startsAt } = await slot(place.id, "19:00");
    // Eight, because the database serves ten requests at a time.
    const replies = await atOnce(
      Array.from({ length: 8 }, () => () => book(place.id, startsAt, 2)),
    );
    expect(replies.filter((reply) => reply.status === 200)).toHaveLength(1);
    expect(
      new Set(replies.filter((r) => r.status !== 200).map((r) => `${r.status} ${r.body.code}`)),
    ).toEqual(new Set(["409 no_table"]));
    const { rows } = await db.query(
      "select count(*)::int n, count(distinct contact_id)::int c from app.reservations where location_id = $1",
      [place.id],
    );
    expect(rows[0]).toEqual({ n: 1, c: 1 });
  });

  test("the database refuses an overlap even when the booking code is bypassed", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const made = await book(place.id, (await slot(place.id, "19:00")).startsAt, 2);
    const other = await openDatabase();
    const insert = `insert into app.table_occupancy (org_id, location_id, table_id, reservation_id, span)
      select org_id, location_id, $1, id, tstzrange(starts_at + interval '4 hours', free_at + interval '4 hours')
      from app.reservations where id = $2`;
    await db.query("begin");
    await db.query(insert, [place.tables.T1, made.body.id]);
    const second = other
      .query(insert, [place.tables.T1, made.body.id])
      .catch((cause) => cause.code);
    await db.query("commit");
    expect(await second).toBe("23P01");
    await other.end();
  });

  test("the smallest table goes first, and only approved groups are joined", async () => {
    const place = await newRestaurant(db, { A: [1, 2], B: [1, 2], C: [1, 2], D: [2, 4] });
    await join(db, place, ["A", "B"], 3, 4);
    const { startsAt } = await slot(place.id, "19:00");
    const tables = [];
    for (const party of [2, 4, 4, 2]) {
      const made = await book(place.id, startsAt, party);
      tables.push(made.status === 200 ? await tablesOf(made.body.id) : made.body.code);
    }
    // A pair takes A, so the A and B group is gone. B and C are never joined for the second four.
    expect(tables).toEqual([["A"], ["D"], "no_table", ["B"]]);
    const later = await slot(place.id, "22:00", 4);
    await book(place.id, later.startsAt, 4);
    const grouped = await book(place.id, later.startsAt, 4);
    expect(await tablesOf(grouped.body.id)).toEqual(["A", "B"]);
  });

  test("the next party can start exactly when the turnover ends", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    await db.query("update app.locations set slot_minutes = 15 where id = $1", [place.id]);
    await book(place.id, (await slot(place.id, "18:00")).startsAt, 2);
    const free = Object.fromEntries(
      (await times(place.id, day, 2)).times.map((t) => [t.label, t.available]),
    );
    expect([free["15:45"], free["16:00"], free["20:00"], free["20:15"]]).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect((await book(place.id, (await slot(place.id, "20:15")).startsAt, 2)).status).toBe(200);
  });

  test("a restaurant that confirms by hand keeps the table until it answers or time runs out", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] }, { manual: true });
    const { startsAt } = await slot(place.id, "19:00");
    const made = await book(place.id, startsAt, 2);
    expect(made.body).toMatchObject({ status: "pending_request" });
    expect((await book(place.id, startsAt, 2)).body.code).toBe("no_table");
    await db.query(
      "update app.reservations set expires_at = now() - interval '1 second' where id = $1",
      [made.body.id],
    );
    expect((await guest("open_booking", { p_token: made.body.token })).body).toMatchObject({
      status: "expired",
      canChange: false,
    });
    expect((await slot(place.id, "19:00")).available).toBe(true);
    expect((await book(place.id, startsAt, 2)).status).toBe(200);
    await db.query("select private.expire_all_holds()");
    const { rows } = await db.query(
      "select status, (select count(*)::int from app.reservation_events e where e.reservation_id = r.id) n from app.reservations r where id = $1",
      [made.body.id],
    );
    expect(rows[0]).toEqual({ status: "expired", n: 2 });
  });
});

describe("times", () => {
  const starts = async (zone: string, date: string, from: number, to: number) => {
    const place = await newRestaurant(
      db,
      { T1: [1, 2] },
      { zone, hours: [from, to], published: false },
    );
    const { rows } = await db.query(
      `select s.starts_at, to_char(s.starts_at at time zone l.time_zone, 'HH24:MI') as clock
       from app.locations l, private.service_starts(l, $2) s where l.id = $1`,
      [place.id, date],
    );
    return { place, rows };
  };

  test("when clocks go forward, no missing hour is offered", async () => {
    for (const [zone, missing] of [
      ["Europe/London", "01"],
      ["Europe/Paris", "02"],
    ] as const) {
      const { rows } = await starts(zone, "2027-03-28", 0, 420);
      const clocks = rows.map((row) => row.clock);
      expect(clocks.filter((clock) => clock.startsWith(missing))).toEqual([]);
      // Seven hours on the clock are six real hours, so four hours of start times remain.
      expect(clocks).toHaveLength(9);
    }
  });

  test("when clocks go back, both hours are offered and told apart", async () => {
    const { place, rows } = await starts("Europe/London", "2027-10-31", 0, 420);
    const instants = rows.map((row) => row.starts_at.getTime());
    expect(new Set(instants).size).toBe(instants.length);
    expect(rows.filter((row) => row.clock === "01:30")).toHaveLength(2);
    const answer = await db.query(
      "select private.times_answer(l, '2027-10-31', 2, true, null) as a from app.locations l where id = $1",
      [place.id],
    );
    const labels = answer.rows[0].a.times.map((t: any) => t.label);
    expect(labels).toContain("01:30 (UTC+1)");
    expect(labels).toContain("01:30 (UTC+0)");
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("the restaurant's own day counts, not UTC", async () => {
    // Auckland is far enough ahead for its evening to fall on another UTC date.
    const place = await newRestaurant(
      db,
      { T1: [1, 2] },
      { zone: "Pacific/Auckland", hours: [480, 780] },
    );
    const date = dayAhead(3, "Pacific/Auckland");
    const first = (await times(place.id, date, 2)).times[0];
    expect(first?.label).toBe("08:00");
    expect(first?.startsAt.slice(0, 10)).not.toBe(date);
    expect((await book(place.id, first?.startsAt ?? "", 2)).status).toBe(200);
  });

  test("closed days, closures and a restaurant without tables give the reason", async () => {
    const place = await newRestaurant(db, {});
    expect((await times(place.id, day, 2)).reason).toBe("no_tables");
    await db.query("delete from app.service_periods where location_id = $1", [place.id]);
    expect((await times(place.id, day, 2)).reason).toBe("closed");
    const shut = await newRestaurant(db, { T1: [1, 2] });
    await db.query(
      `insert into app.closures (org_id, location_id, span, reason) select org_id, id,
       tstzrange($2::date::timestamp at time zone 'Europe/Paris', ($2::date + 1)::timestamp at time zone 'Europe/Paris'), 'Repairs'
       from app.locations where id = $1`,
      [shut.id, day],
    );
    expect(await times(shut.id, day, 2)).toMatchObject({ times: [], reason: "closed_that_day" });
    const open = await slot(shut.id, "19:00", 2, dayAhead(4));
    const sameTime = new Date(Date.parse(open.startsAt) - 86_400_000).toISOString();
    expect((await book(shut.id, sameTime, 2)).body.code).toBe("invalid");
  });
});

describe("changing a booking", () => {
  test("a guest moves and cancels, and the table is freed once", async () => {
    const place = await newRestaurant(db, { T1: [1, 2], F1: [2, 4] });
    const { body } = await book(place.id, (await slot(place.id, "19:00")).startsAt, 2);
    // The guest's own table does not stand in the way of a small shift.
    await book(place.id, (await slot(place.id, "19:00")).startsAt, 2);
    const near = await guest("find_new_times", { p_token: body.token, p_date: day, p_guests: 2 });
    const target = near.body.times.find((t: any) => t.label === "19:30");
    expect(target.available).toBe(true);
    expect((await slot(place.id, "19:30")).available).toBe(false);
    const change = {
      p_token: body.token,
      p_version: body.version,
      p_starts_at: target.startsAt,
      p_guests: 2,
    };
    const moved = await guest("move_booking", change);
    expect(moved.body).toMatchObject({
      status: "confirmed",
      version: 2,
      reference: body.reference,
    });
    expect(Date.parse(moved.body.startsAt)).toBe(Date.parse(target.startsAt));
    expect((await guest("move_booking", change)).body.code).toBe("changed_elsewhere");
    const cancelled = await guest("cancel_booking", { p_token: body.token, p_version: 2 });
    expect(cancelled.body).toMatchObject({ status: "cancelled", canChange: false });
    expect((await guest("cancel_booking", { p_token: body.token, p_version: 3 })).body.code).toBe(
      "not_allowed",
    );
    expect(await tablesOf(body.id)).toEqual([]);
    expect((await slot(place.id, "19:30")).available).toBe(true);
  });

  test("a move that fails leaves the old booking and its table alone", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const first = await book(place.id, (await slot(place.id, "18:00")).startsAt, 2);
    const late = await slot(place.id, "21:00");
    await book(place.id, late.startsAt, 2);
    const moved = await guest("move_booking", {
      p_token: first.body.token,
      p_version: 1,
      p_starts_at: late.startsAt,
      p_guests: 2,
    });
    expect([moved.status, moved.body.code]).toEqual([409, "no_table"]);
    expect((await guest("open_booking", { p_token: first.body.token })).body).toMatchObject({
      version: 1,
      startsAt: first.body.startsAt,
    });
    expect(await tablesOf(first.body.id)).toEqual(["T1"]);
  });

  test("two guests swapping tables at once never deadlock or overlap", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const early = await slot(place.id, "18:00");
    const late = await slot(place.id, "21:00");
    const a = (await book(place.id, early.startsAt, 2)).body;
    const b = (await book(place.id, late.startsAt, 2)).body;
    const free = (await slot(place.id, "15:00")).startsAt;
    const replies = await Promise.all([
      guest("move_booking", {
        p_token: a.token,
        p_version: 1,
        p_starts_at: late.startsAt,
        p_guests: 2,
      }),
      guest("move_booking", { p_token: b.token, p_version: 1, p_starts_at: free, p_guests: 2 }),
    ]);
    expect(replies[1]?.status).toBe(200);
    expect([200, 409]).toContain(replies[0]?.status);
  });

  test("online changes stop 24 hours ahead, and an old link stops working", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const { body } = await book(place.id, (await slot(place.id, "19:00")).startsAt, 2);
    await db.query("update app.reservations set change_until = now() where id = $1", [body.id]);
    const late = await guest("cancel_booking", { p_token: body.token, p_version: 1 });
    expect([late.status, late.body.code]).toEqual([409, "not_allowed"]);
    await db.query(
      "update private.guest_access_tokens set expires_at = now() where resource_id = $1",
      [body.id],
    );
    expect((await guest("open_booking", { p_token: body.token })).body).toBeNull();
    expect((await guest("cancel_booking", { p_token: body.token, p_version: 1 })).status).toBe(404);
  });
});

describe("staff", () => {
  let host: Person;
  let manager: Person;
  let server: Person;
  let paris: Person;
  let kitchen: Person;
  let london: string;
  let open: string;

  beforeAll(async () => {
    [host, manager, server, paris, kitchen] = (await Promise.all(
      ["host", "manager", "server", "paris", "kitchen"].map(newPerson),
    )) as [Person, Person, Person, Person, Person];
    await hire(db, host, "host", "london");
    await hire(db, manager, "manager", "london");
    await hire(db, server, "server", "london");
    await hire(db, paris, "host", "paris");
    await hire(db, kitchen, "kitchen", "london");
    london = await locationId(db, "london");
    // The next open day in London with a full evening ahead.
    for (let ahead = 2; ; ahead += 1) {
      open = dayAhead(ahead, "Europe/London");
      if ((await times(london, open, 2)).times.length === 7) break;
    }
  });

  const add = (person: Person, startsAt: string | null, more: Record<string, unknown> = {}) =>
    staff(person, "add_reservation", {
      p_location_id: london,
      p_starts_at: startsAt,
      p_guests: 2,
      p_name: "Phone Guest",
      p_email: "phone.guest@example.invalid",
      p_phone: "+44 20 7946 0000",
      p_note: null,
      p_table_ids: null,
      p_walk_in: false,
      p_key: randomUUID(),
      ...more,
    });
  const read = async (person: Person, id: string) =>
    (await staff(person, "get_reservation", { p_reservation_id: id })).body;

  test("a host books, seats and completes; the history and the messages are recorded", async () => {
    const { startsAt } = await slot(london, "17:30", 2, open);
    const made = await add(host, startsAt);
    expect(made.status).toBe(200);
    const day = await staff(host, "list_reservations", {
      p_location_id: london,
      p_from: open,
      p_days: 1,
    });
    expect(day.body.reservations).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: made.body, name: "Phone Guest" })]),
    );
    const early = await staff(host, "set_reservation_status", {
      p_reservation_id: made.body,
      p_version: 1,
      p_status: "seated",
      p_reason: null,
    });
    expect(early.body.code).toBe("not_allowed");
    await db.query(
      `update app.reservations set starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour',
       free_at = now() + interval '75 minutes' where id = $1`,
      [made.body],
    );
    for (const [version, status] of [
      [1, "seated"],
      [2, "completed"],
    ] as const) {
      const reply = await staff(host, "set_reservation_status", {
        p_reservation_id: made.body,
        p_version: version,
        p_status: status,
        p_reason: null,
      });
      expect(reply.status, status).toBe(204);
    }
    const seen = await read(host, made.body);
    expect(seen).toMatchObject({ status: "completed", tables: [] });
    expect(seen.events.map((e: any) => [e.to, e.actor])).toEqual([
      ["completed", "Test host"],
      ["seated", "Test host"],
      ["confirmed", "Test host"],
    ]);
  });

  test("a host sees masked contact details, a manager full ones, a server and the kitchen none", async () => {
    const { startsAt } = await slot(london, "20:30", 2, open);
    const { body: id } = await add(host, startsAt);
    expect((await read(host, id)).contact).toMatchObject({
      email: "p***@example.invalid",
      phone: "***000",
    });
    expect((await read(manager, id)).contact).toMatchObject({
      email: "phone.guest@example.invalid",
    });
    const args = { p_location_id: london, p_from: open, p_days: 1 };
    const list = await staff(server, "list_reservations", args);
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toMatch(/@|7946/);
    expect((await staff(server, "get_reservation", { p_reservation_id: id })).status).toBe(403);
    expect((await staff(kitchen, "list_reservations", args)).status).toBe(403);
    expect((await staff(paris, "list_reservations", args)).status).toBe(404);
    expect((await staff(paris, "get_reservation", { p_reservation_id: id })).status).toBe(404);
    const cancel = { p_reservation_id: id, p_version: 1, p_status: "cancelled", p_reason: null };
    expect((await staff(paris, "set_reservation_status", cancel)).status).toBe(404);
    expect((await staff(server, "set_reservation_status", cancel)).status).toBe(403);
    expect((await rpc("list_reservations", null, args)).status).toBe(401);
  });

  test("managing Paris does not reveal contact details in London, where the person only hosts", async () => {
    const both = await newPerson("both");
    const membership = await hire(db, both, "manager", "paris");
    await db.query(
      `insert into app.location_memberships (org_id, membership_id, location_id, role)
       select org_id, id, $2, 'host' from app.memberships where id = $1`,
      [membership, london],
    );
    const { body: id } = await add(host, (await slot(london, "20:00", 2, open)).startsAt);
    expect((await read(both, id)).contact).toMatchObject({ full: false, phone: "***000" });
  });

  test("staff choose a table or an approved group, never another combination", async () => {
    const { startsAt } = await slot(london, "17:30", 2, open);
    const { rows } = await db.query(
      "select code, id from app.dining_tables where location_id = $1",
      [london],
    );
    const id = Object.fromEntries(rows.map((row) => [row.code, row.id]));
    const pick = (codes: string[], guests: number) =>
      add(host, startsAt, { p_table_ids: codes.map((code) => id[code]), p_guests: guests });
    const pair = await pick(["F4", "F5"], 7);
    expect(await tablesOf(pair.body)).toEqual(["F4", "F5"]);
    expect((await pick(["F4"], 2)).body.code).toBe("no_table");
    expect((await pick(["F1", "F2"], 7)).body.code).toBe("invalid");
    expect((await pick(["T1"], 3)).body.code).toBe("invalid");
    const abroad = await db.query(
      "select id from app.dining_tables where location_id = $1 limit 1",
      [await locationId(db, "paris")],
    );
    expect((await add(host, startsAt, { p_table_ids: [abroad.rows[0].id] })).body.code).toBe(
      "invalid",
    );
    // The private room is never given out automatically online.
    expect(await tablesOf((await pick(["PR"], 10)).body)).toEqual(["PR"]);
  });

  test("a block and a booking racing for one table cannot both win", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const boss = await newPerson("owner");
    await hire(db, boss, "owner", "london");
    const time = await slot(place.id, "19:00");
    const block = () =>
      staff(boss, "block_tables", {
        p_location_id: place.id,
        p_table_ids: [place.tables.T1],
        p_from: time.startsAt,
        p_to: new Date(Date.parse(time.startsAt) + 3_600_000).toISOString(),
        p_reason: "Repair",
      });
    const [blocked, booked] = await atOnce<{ status: number; body: any }>([
      block,
      () => book(place.id, time.startsAt, 2),
    ]);
    expect([blocked?.status, booked?.status].filter((status) => status === 200)).toHaveLength(1);
    expect([blocked?.status, booked?.status]).toContain(409);
    if (blocked?.status === 200) {
      expect((await slot(place.id, "19:00")).available).toBe(false);
      await staff(boss, "release_block", { p_location_id: place.id, p_block_id: blocked.body });
      expect((await book(place.id, time.startsAt, 2)).status).toBe(200);
    } else {
      expect((await block()).body.code).toBe("no_table");
    }
  });

  test("a closure warns about bookings, keeps them and stops new ones", async () => {
    const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] });
    const boss = await newPerson("owner");
    await hire(db, boss, "owner", "london");
    const time = await slot(place.id, "19:00");
    const made = await book(place.id, time.startsAt, 2);
    const close = (keep: boolean) =>
      staff(boss, "add_closure", {
        p_location_id: place.id,
        p_from: time.startsAt,
        p_to: new Date(Date.parse(time.startsAt) + 7_200_000).toISOString(),
        p_reason: "Party",
        p_keep_bookings: keep,
      });
    expect((await close(false)).body.details).toContain("1 booking falls in this time");
    expect((await close(true)).status).toBe(200);
    expect((await guest("open_booking", { p_token: made.body.token })).body.status).toBe(
      "confirmed",
    );
    expect((await book(place.id, time.startsAt, 2)).body.code).toBe("invalid");
  });

  test("only a manager corrects a mistake, with a reason, and only if the table is free", async () => {
    const { startsAt } = await slot(london, "18:00", 6, open);
    const { body: id } = await add(host, startsAt, { p_guests: 6 });
    await staff(host, "set_reservation_status", {
      p_reservation_id: id,
      p_version: 1,
      p_status: "cancelled",
      p_reason: "Called to cancel",
    });
    const fix = {
      p_reservation_id: id,
      p_version: 2,
      p_status: "confirmed",
      p_reason: "Wrong guest cancelled",
    };
    expect((await staff(host, "correct_reservation", fix)).status).toBe(403);
    expect((await staff(manager, "correct_reservation", { ...fix, p_reason: "" })).status).toBe(
      400,
    );
    expect(
      (await staff(manager, "correct_reservation", { ...fix, p_status: "completed" })).status,
    ).toBe(409);
    expect((await staff(manager, "correct_reservation", fix)).status).toBe(204);
    expect(await tablesOf(id)).toHaveLength(1);
    const { rows } = await db.query("select action from app.audit_events where resource_id = $1", [
      id,
    ]);
    expect(rows).toEqual([{ action: "booking.corrected" }]);
  });

  test("a table with guests cannot be removed or shrunk, and stale edits are refused", async () => {
    const { startsAt } = await slot(london, "19:00", 6, open);
    const { rows } = await db.query(
      "select * from app.dining_tables where location_id = $1 and code = 'S2'",
      [london],
    );
    const table = rows[0];
    await add(host, startsAt, { p_guests: 5, p_table_ids: [table.id] });
    const save = (more: Record<string, unknown>, person = manager) =>
      staff(person, "save_table", {
        p_location_id: london,
        p_table_id: table.id,
        p_version: table.version,
        p_area_id: table.area_id,
        p_code: "S2",
        p_min: 4,
        p_max: 6,
        p_shape: "rectangle",
        p_x: 14,
        p_y: 10,
        p_auto_book: true,
        p_active: true,
        ...more,
      });
    expect((await save({ p_active: false })).body.code).toBe("not_allowed");
    expect((await save({ p_max: 4 })).body.code).toBe("not_allowed");
    expect((await save({ p_code: "S1" })).body.code).toBe("invalid");
    expect((await save({}, host)).status).toBe(403);
    expect((await save({ p_y: 11 })).status).toBe(200);
    expect((await save({ p_y: 12 })).body.code).toBe("changed_elsewhere");
  });

  test("the booking history cannot be rewritten, and old contact details are erased", async () => {
    const place = await newRestaurant(db, { T1: [1, 2] });
    const { body } = await book(place.id, (await slot(place.id, "19:00")).startsAt, 2, {
      p_note: "Nut allergy",
    });
    await expect(
      db.query("update app.reservation_events set reason = 'x' where reservation_id = $1", [
        body.id,
      ]),
    ).rejects.toThrow("cannot be changed");
    await db.query(
      "update app.guest_contacts set erase_after = now() where id = (select contact_id from app.reservations where id = $1)",
      [body.id],
    );
    await db.query("select private.erase_old_contacts()");
    const { rows } = await db.query(
      `select c.name, c.email, c.phone, r.note, r.party_size from app.reservations r
       join app.guest_contacts c on c.id = r.contact_id where r.id = $1`,
      [body.id],
    );
    expect(rows[0]).toEqual({
      name: "Erased",
      email: null,
      phone: null,
      note: null,
      party_size: 2,
    });
  });
});
