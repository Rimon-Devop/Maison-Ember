import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  book,
  dayAhead,
  type Dishes,
  line,
  newRestaurant,
  openKitchen,
  order,
  pickupTimes,
  retire,
  tableCode,
  type TestRestaurant,
  times,
} from "./booking-support";
import {
  auth,
  fromAddress,
  hire,
  newAddress,
  newPerson,
  newVisitor,
  openDatabase,
  type Person,
  rpc,
  signIn,
} from "./support";

let db: Client;
let place: TestRestaurant;
let dishes: Dishes;
const day = dayAhead(3);
beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(
    db,
    { T1: [1, 2], T2: [1, 2], T3: [1, 2], T4: [1, 2] },
    { hours: [0, 1440] },
  );
  dishes = await openKitchen(db, place, { perSlot: 50 });
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

async function newGuest(label: string): Promise<Person> {
  const person = await newPerson(label);
  await rpc("open_guest_account", person.token);
  return person;
}
const visits = async (person: Person) => (await rpc("my_visits", person.token)).body;
const at = async (label: string) =>
  (await times(place.id, day, 2)).times.find((time) => time.label === label)!.startsAt;
const pickup = async () => (await pickupTimes(place.id, day)).times[8]!.startsAt;

test("what a signed-in guest books and orders is in their account, and in nobody else's", async () => {
  const [ines, oskar] = [await newGuest("ines"), await newGuest("oskar")];
  const booked = await book(place.id, await at("12:00"), 2, {}, ines.token);
  const ordered = await order(
    place.id,
    [line(dishes.plain, 2)],
    { p_pickup_at: await pickup() },
    ines.token,
  );
  expect([booked.status, ordered.status]).toEqual([200, 200]);
  const mine = await visits(ines);
  expect(mine.bookings).toMatchObject([{ id: booked.body.id, status: "confirmed", guests: 2 }]);
  expect(mine.orders).toMatchObject([{ id: ordered.body.id, total: 2000, dishes: "2 Plain dish" }]);
  expect(await visits(oskar)).toEqual({ bookings: [], orders: [] });

  // The ID opens the record for its owner only. For everyone else it does not exist.
  const open = (name: string, token: string | null, id: string) =>
    rpc(name, token, { p_token: id }, fromAddress(newAddress()));
  expect((await open("open_booking", ines.token, booked.body.id)).body.reference).toBe(
    booked.body.reference,
  );
  expect((await open("open_order", ines.token, ordered.body.id)).body.total).toBe(2000);
  for (const token of [oskar.token, null]) {
    expect((await open("open_booking", token, booked.body.id)).body).toBeNull();
    expect((await open("open_order", token, ordered.body.id)).body).toBeNull();
    const change = await rpc(
      "cancel_booking",
      token,
      { p_token: booked.body.id, p_version: 1 },
      fromAddress(newAddress()),
    );
    expect(change.status).toBe(404);
  }
  const cancelled = await rpc("cancel_booking", ines.token, {
    p_token: booked.body.id,
    p_version: 1,
  });
  expect(cancelled.body.status).toBe("cancelled");
});

test("an earlier booking joins the account by its private link, never by its email address", async () => {
  const [ines, oskar] = [await newGuest("ines"), await newGuest("oskar")];
  const booked = await book(place.id, await at("15:00"), 2, { p_email: ines.email });
  expect((await visits(ines)).bookings).toEqual([]);
  const claim = (person: Person, token: string) =>
    rpc("claim_link", person.token, { p_token: token }, fromAddress(newAddress()));
  expect((await claim(ines, booked.body.token)).status).toBe(204);
  expect((await claim(ines, booked.body.token)).status).toBe(204);
  expect((await visits(ines)).bookings).toHaveLength(1);
  // A record belongs to one account. The link itself keeps working for whoever holds it.
  expect((await claim(oskar, booked.body.token)).body.code).toBe("not_allowed");
  expect((await claim(oskar, booked.body.id)).status).toBe(404);
  expect((await claim(oskar, "A".repeat(43))).status).toBe(404);
  const ordered = await order(place.id, [line(dishes.plain)], {
    p_table: await tableCode(db, place.tables.T1!),
    p_email: null,
  });
  expect((await claim(oskar, ordered.body.token)).status).toBe(204);
  expect((await visits(oskar)).orders).toMatchObject([{ mode: "dine_in" }]);
});

test("a staff booking does not land in the account of the person who typed it", async () => {
  const host = await newGuest("host");
  await hire(db, host, "host", place.slug);
  const made = await rpc("add_reservation", host.token, {
    p_location_id: place.id,
    p_starts_at: await at("20:00"),
    p_guests: 2,
    p_name: "Phone Guest",
    p_email: null,
    p_phone: null,
    p_note: null,
    p_table_ids: null,
    p_walk_in: false,
    p_key: randomUUID(),
  });
  expect(made.status).toBe(200);
  expect((await visits(host)).bookings).toEqual([]);
});

test("preferences are private, checked and optional", async () => {
  const [ines, oskar] = [await newGuest("ines"), await newGuest("oskar")];
  const save = (person: Person, more: Record<string, unknown> = {}) =>
    rpc("save_preferences", person.token, {
      p_location_id: place.id,
      p_guests: 4,
      p_note: "A quiet table",
      ...more,
    });
  const empty = { locationId: null, guests: null, note: null };
  expect((await rpc("my_preferences", ines.token)).body).toEqual(empty);
  expect((await save(ines)).status).toBe(204);
  expect((await rpc("my_preferences", ines.token)).body).toEqual({
    locationId: place.id,
    guests: 4,
    note: "A quiet table",
  });
  expect((await rpc("my_preferences", oskar.token)).body).toEqual(empty);
  const bad = await save(ines, { p_guests: 21, p_note: "x".repeat(201), p_location_id: ines.id });
  expect(Object.keys(JSON.parse(bad.body.details).fieldErrors)).toHaveLength(3);
  await save(ines, { p_location_id: null, p_guests: null, p_note: " " });
  expect((await rpc("my_preferences", ines.token)).body).toEqual(empty);
});

test("account functions refuse visitors without a guest account", async () => {
  const visitor = await newVisitor();
  const stranger = await newPerson("stranger");
  for (const name of ["my_visits", "my_preferences"]) {
    expect((await rpc(name, null)).status).toBe(401);
    expect((await rpc(name, visitor.token)).status).toBe(403);
    expect((await rpc(name, stranger.token)).status).toBe(403);
  }
});

test("deleting the account removes the person and keeps the figures", async () => {
  const ines = await newGuest("ines");
  const booked = await book(place.id, await at("09:00"), 2, { p_note: "By the wall" }, ines.token);
  await rpc("save_preferences", ines.token, { p_location_id: null, p_guests: 2, p_note: "Quiet" });
  const early = await rpc("delete_my_account", ines.token);
  expect([early.status, early.body.code]).toEqual([409, "not_allowed"]);
  await rpc("cancel_booking", ines.token, { p_token: booked.body.id, p_version: 1 });
  expect((await rpc("delete_my_account", ines.token)).status).toBe(204);

  expect((await rpc("my_visits", ines.token)).status).toBe(401);
  expect((await signIn(ines.email, ines.password)).status).toBe(400);
  expect((await auth("user", undefined, { token: ines.token })).status).toBeGreaterThanOrEqual(400);
  const { rows } = await db.query(
    `select r.customer_id, r.note, r.status, c.name, c.email,
       (select count(*)::int from app.customers where user_id = $2) customers
     from app.reservations r join app.guest_contacts c on c.id = r.contact_id where r.id = $1`,
    [booked.body.id, ines.id],
  );
  expect(rows[0]).toEqual({
    customer_id: null,
    note: null,
    status: "cancelled",
    name: "Erased",
    email: null,
    customers: 0,
  });
});

test("a staff sign-in and a demo cannot be deleted this way", async () => {
  const boss = await newGuest("boss");
  await hire(db, boss, "manager", place.slug);
  expect((await rpc("delete_my_account", boss.token)).body.code).toBe("not_allowed");
  const visitor = await newVisitor();
  await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
  expect((await rpc("delete_my_account", visitor.token)).body.code).toBe("not_allowed");
  await rpc("end_demo", visitor.token);
});
