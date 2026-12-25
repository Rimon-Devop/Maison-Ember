/* eslint-disable @typescript-eslint/no-explicit-any -- raw replies are asserted, not used */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  atOnce,
  book,
  dayAhead,
  newRestaurant,
  overlaps,
  retire,
  type TestRestaurant,
  times,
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
let owner: Person;
beforeAll(async () => {
  db = await openDatabase();
  owner = await newPerson("owner");
  await hire(db, owner, "owner", "london");
});
afterAll(async () => {
  expect(await overlaps(db)).toBe(0);
  await retire(db);
  await db.end();
});

const day = dayAhead(3);
const guest = (name: string, args: Record<string, unknown>, address = newAddress()) =>
  rpc(name, null, args, fromAddress(address));

describe("waitlist", () => {
  /** One table, booked from 18:00 to 23:00, so every start from 18:00 on is taken. */
  async function fullEvening() {
    const place = await newRestaurant(db, { T1: [1, 2] }, { hours: [1080, 1380] });
    const list = (await times(place.id, day, 2)).times;
    const at = (label: string) => list.find((t) => t.label === label)?.startsAt ?? "";
    const taken = [await book(place.id, at("18:30"), 2), await book(place.id, at("21:00"), 2)];
    return { place, at, taken };
  }
  const wait = (place: TestRestaurant, earliest: string, latest: string, more = {}) =>
    guest("join_waitlist", {
      p_location_id: place.id,
      p_date: day,
      p_guests: 2,
      p_earliest: earliest,
      p_latest: latest,
      p_name: "Waiting Guest",
      p_email: "waiting@example.invalid",
      p_phone: null,
      p_agreed: true,
      ...more,
    });
  const entry = async (place: TestRestaurant) =>
    (await rpc("list_waitlist", owner.token, { p_location_id: place.id })).body[0];
  const offer = (row: any, startsAt: string, minutes = 30) =>
    rpc("offer_table", owner.token, {
      p_entry_id: row.id,
      p_version: row.version,
      p_starts_at: startsAt,
      p_minutes: minutes,
    });
  const cancel = (booking: any) =>
    guest("cancel_booking", { p_token: booking.body.token, p_version: 1 });

  test("a guest waits, gets an offer and accepts it once", async () => {
    const { place, at, taken } = await fullEvening();
    const joined = await wait(place, at("18:00"), at("21:00"));
    expect(joined.body).toMatchObject({ status: "waiting", guests: 2 });
    // Nothing is free yet, so nothing can be offered.
    expect((await offer(await entry(place), at("18:30"))).body.code).toBe("invalid");
    await cancel(taken[0]);
    expect((await offer(await entry(place), at("18:30"))).status).toBe(204);
    const seen = await guest("open_waitlist", { p_token: joined.body.token });
    expect(seen.body).toMatchObject({ status: "offered" });
    const accepted = await atOnce(
      [1, 2].map(() => () => guest("accept_offer", { p_token: joined.body.token })),
    );
    expect(accepted.map((reply) => reply.status)).toEqual([200, 200]);
    expect(accepted[0]?.body.id).toBe(accepted[1]?.body.id);
    expect(accepted[0]?.body).toMatchObject({ status: "confirmed", name: "Waiting Guest" });
    expect((await guest("open_waitlist", { p_token: joined.body.token })).body.status).toBe(
      "booked",
    );
  });

  test("an offer keeps no table: another guest may take it first", async () => {
    const { place, at, taken } = await fullEvening();
    const joined = await wait(place, at("18:00"), at("20:30"));
    await cancel(taken[0]);
    await offer(await entry(place), at("18:30"));
    expect((await book(place.id, at("18:30"), 2)).status).toBe(200);
    const late = await guest("accept_offer", { p_token: joined.body.token });
    expect([late.status, late.body.code]).toEqual([409, "no_table"]);
    expect((await guest("open_waitlist", { p_token: joined.body.token })).body.status).toBe(
      "offered",
    );
  });

  test("an offer ends, the guest keeps waiting, and may leave", async () => {
    const { place, at, taken } = await fullEvening();
    const { body } = await wait(place, at("18:00"), at("20:30"));
    await cancel(taken[0]);
    await offer(await entry(place), at("18:30"));
    await db.query(
      "update app.waitlist_entries set offer_expires_at = now() where location_id = $1",
      [place.id],
    );
    expect((await guest("accept_offer", { p_token: body.token })).body.code).toBe("not_allowed");
    expect((await guest("open_waitlist", { p_token: body.token })).body.status).toBe("waiting");
    expect((await offer(await entry(place), at("18:30"))).status).toBe(204);
    expect((await guest("leave_waitlist", { p_token: body.token })).status).toBe(204);
    expect((await guest("accept_offer", { p_token: body.token })).body.code).toBe("not_allowed");
    expect((await offer(await entry(place), at("18:30"))).body.code).toBe("not_allowed");
  });

  test("waiting is refused while a table is free, and a booking link opens no waitlist entry", async () => {
    const { place, at, taken } = await fullEvening();
    expect((await wait(place, "2020-01-01T00:00:00Z", at("21:00"))).body.code).toBe("invalid");
    expect((await wait(place, at("18:00"), at("21:00"), { p_agreed: false })).body.code).toBe(
      "invalid",
    );
    expect((await guest("open_waitlist", { p_token: taken[0]?.body.token })).body).toBeNull();
    await cancel(taken[0]);
    expect((await wait(place, at("18:00"), at("21:00"))).body.code).toBe("not_allowed");
  });
});

describe("inquiries and messages", () => {
  const inquiry = async (more: Record<string, unknown> = {}) => ({
    p_location_id: await locationId(db, "london"),
    p_date: dayAhead(40),
    p_guests: 10,
    p_format: "The Hearth Table",
    p_budget_minor: 80000,
    p_details: "Two vegetarians.\nThank you.",
    p_name: "Event Guest",
    p_email: "event@example.invalid",
    p_phone: null,
    p_agreed: true,
    ...more,
  });

  test("an inquiry reaches the right restaurant, moves through stages and books nothing", async () => {
    const [host, manager, paris] = (await Promise.all(
      ["host", "manager", "paris"].map(newPerson),
    )) as [Person, Person, Person];
    await hire(db, host, "host", "london");
    await hire(db, manager, "manager", "london");
    await hire(db, paris, "manager", "paris");
    const london = await locationId(db, "london");
    const name = `Event ${randomUUID().slice(0, 8)}`;
    expect((await guest("send_event_inquiry", await inquiry({ p_name: name }))).status).toBe(204);
    const list = async (person: Person, slug: string) =>
      (await rpc("list_inquiries", person.token, { p_location_id: await locationId(db, slug) }))
        .body;
    const mine = (await list(host, "london")).find((i: any) => i.contact.name === name);
    expect(mine).toMatchObject({ stage: "new", contact: { email: "e***@example.invalid" } });
    expect((await list(paris, "paris")).some((i: any) => i.contact.name === name)).toBe(false);
    const update = (person: Person, version: number, stage: string, quote: number | null) =>
      rpc("update_inquiry", person.token, {
        p_inquiry_id: mine.id,
        p_version: version,
        p_stage: stage,
        p_quote_minor: quote,
        p_note: "Called back",
      });
    expect((await update(paris, 1, "contacted", null)).status).toBe(404);
    expect((await update(host, 1, "contacted", null)).status).toBe(204);
    expect((await update(host, 2, "quoted", 90000)).status).toBe(403);
    expect((await update(manager, 1, "quoted", 90000)).body.code).toBe("changed_elsewhere");
    expect((await update(manager, 2, "quoted", null)).body.code).toBe("invalid");
    expect((await update(manager, 2, "quoted", 90000)).status).toBe(204);
    expect((await update(manager, 3, "accepted", 90000)).status).toBe(204);
    const { rows } = await db.query(
      `select (select count(*)::int from app.audit_events where resource_id = $1) as audited,
        (select count(*)::int from app.reservations r join app.guest_contacts c on c.id = r.contact_id
         where r.location_id = $2 and c.name = $3) as booked`,
      [mine.id, london, name],
    );
    expect(rows[0]).toEqual({ audited: 3, booked: 0 });
  });

  test("bad inquiries are refused and one address cannot flood the inbox", async () => {
    for (const [field, more] of [
      ["date", { p_date: dayAhead(-1) }],
      ["guests", { p_guests: 0 }],
      ["budget", { p_budget_minor: -1 }],
      ["details", { p_details: "x".repeat(1001) }],
      ["email", { p_email: "no" }],
    ] as const) {
      const reply = await guest("send_event_inquiry", await inquiry(more));
      expect(Object.keys(JSON.parse(reply.body.details).fieldErrors)).toEqual([field]);
    }
    const address = newAddress();
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push(
        (
          await guest(
            "send_message",
            {
              p_location_id: null,
              p_name: "Guest",
              p_email: "guest@example.invalid",
              p_message: "Do you have parking?",
              p_agreed: true,
            },
            address,
          )
        ).status,
      );
    }
    expect(statuses).toEqual([204, 204, 204, 204, 204, 429]);
    const all = await rpc("list_messages", owner.token, {
      p_location_id: await locationId(db, "paris"),
    });
    expect(all.body[0]).toMatchObject({ forGroup: true, status: "new", version: 1 });
    const mark = async (version: number) =>
      rpc("set_message_status", owner.token, {
        p_location_id: await locationId(db, "paris"),
        p_message_id: all.body[0].id,
        p_version: version,
        p_status: "answered",
      });
    expect((await mark(1)).status).toBe(204);
    expect((await mark(1)).body.code).toBe("changed_elsewhere");
  });
});

test("a demo has its own tables, bookings and inquiries, and removing it leaves nothing", async () => {
  const visitor = await newVisitor();
  const other = await newVisitor();
  const london: string[] = [];
  for (const { token } of [visitor, other]) {
    expect((await rpc("start_demo", token, {}, fromAddress(newAddress()))).status).toBe(200);
    const access = await rpc("my_access", token);
    london.push(access.body.find((row: any) => row.slug === "london").location_id);
  }
  const floor = await rpc("get_floor", visitor.token, { p_location_id: london[0], p_at: null });
  expect(floor.body.tables).toHaveLength(14);
  expect(floor.body.groups).toHaveLength(2);
  const { rows } = await db.query(
    "select org_id, (select count(*)::int from app.reservations r where r.location_id = l.id) n from app.locations l where id = $1",
    [london[0]],
  );
  expect(rows[0].n).toBeGreaterThan(6);
  expect(
    (await rpc("list_waitlist", visitor.token, { p_location_id: london[0] })).body,
  ).toHaveLength(1);
  expect(
    (await rpc("get_floor", visitor.token, { p_location_id: london[1], p_at: null })).status,
  ).toBe(404);
  // A demo restaurant can be booked by its visitor and by nobody else.
  const at = { p_location_id: london[0], p_date: dayAhead(1, "Europe/London"), p_guests: 2 };
  expect((await rpc("find_times", visitor.token, at)).status).toBe(200);
  expect((await rpc("find_times", other.token, at)).status).toBe(404);
  expect((await rpc("find_times", null, at)).status).toBe(404);
  expect((await rpc("end_demo", visitor.token)).status).toBe(204);
  for (const table of [
    "reservations",
    "guest_contacts",
    "table_occupancy",
    "dining_tables",
    "outbox_events",
  ]) {
    const left = await db.query(`select count(*)::int n from app.${table} where org_id = $1`, [
      rows[0].org_id,
    ]);
    expect(left.rows[0].n, table).toBe(0);
  }
});
