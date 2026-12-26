/* eslint-disable @typescript-eslint/no-explicit-any -- replies are checked by the assertions */
import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  dayAhead,
  type Dishes,
  line,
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
let manager: Person;
let server: Person;

const TABLES: Record<string, [number, number]> = Object.fromEntries(
  Array.from({ length: 12 }, (_, i) => [`T${i + 1}`, [1, 4]]),
);
beforeAll(async () => {
  db = await openDatabase();
  place = await newRestaurant(db, TABLES, { hours: [0, 1440] });
  dishes = await openKitchen(db, place, { perSlot: 50 });
  [manager, server] = (await Promise.all(["manager", "server"].map(newPerson))) as [Person, Person];
  await hire(db, manager, "manager", place.slug);
  await hire(db, server, "server", place.slug);
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

/** What the job does every minute, for one restaurant and at a chosen moment. */
const run = (at: string | Date = new Date(Date.now() + 1000), where = place.id) =>
  db.query("select private.run_messages($1, $2) as handled", [at, where]);
const messages = async (resource: string) =>
  (
    await db.query(
      `select e.id, e.topic, e.status, e.reason, e.attempts, e.planned_at, m.subject, m.body, m.language
       from app.outbox_events e left join app.captured_messages m on m.event_id = e.id
       where e.resource_id = $1 order by e.id`,
      [resource],
    )
  ).rows;
async function booking(day: number, language = "en", at = place) {
  const free = (await times(at.id, dayAhead(day), 2)).times.filter((t) => t.available);
  const reply = await rpc(
    "create_booking",
    null,
    {
      p_location_id: at.id,
      p_starts_at: free[Math.floor(free.length / 2)]!.startsAt,
      p_guests: 2,
      p_name: "Test Guest",
      p_email: "guest@example.invalid",
      p_phone: null,
      p_note: null,
      p_agreed: true,
      p_key: randomUUID(),
    },
    { ...fromAddress(newAddress()), "accept-language": language },
  );
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body as any;
}
const cancel = (made: any) =>
  rpc("cancel_booking", null, { p_token: made.token, p_version: made.version });
const inbox = async (who = manager, where = place.id, status: string | null = null) =>
  rpc("get_notifications", who.token, { p_location_id: where, p_status: status });

describe("messages about bookings", () => {
  test("a confirmation says what was booked, without a name, address or link", async () => {
    const made = await booking(10);
    await run();
    const [confirmed, reminder] = await messages(made.id);
    expect(confirmed).toMatchObject({
      topic: "booking.confirmed",
      status: "captured",
      language: "en",
      subject: "Your table at Maison Ember Testville is confirmed",
    });
    expect(confirmed.body).toContain(made.reference);
    expect(confirmed.body).toContain("2 guests");
    expect(confirmed.body).not.toMatch(/Test Guest|example\.invalid|\{/);
    expect(confirmed.body).not.toContain(made.token);
    expect(reminder).toMatchObject({ topic: "booking.reminder", status: "queued" });
    expect(+reminder.planned_at).toBe(Date.parse(made.startsAt) - 86_400_000);
  });

  test("guests get the language they used on the site", async () => {
    const made = await booking(10, "nl");
    await run();
    const [confirmed] = await messages(made.id);
    expect(confirmed).toMatchObject({
      language: "nl",
      subject: "Uw tafel bij Maison Ember Testville is bevestigd",
    });
    expect(confirmed.body).toMatch(/\d{1,2} [a-z]+ om \d\d:\d\d, 2 gasten/);
  });

  test("runs at the same moment write each message once", async () => {
    const made = await Promise.all([booking(11), booking(11), booking(11), booking(11)]);
    const workers = await Promise.all(Array.from({ length: 5 }, () => openDatabase()));
    try {
      await Promise.all(
        workers.map((c) => c.query("select private.run_messages(now(), $1)", [place.id])),
      );
      await run();
    } finally {
      await Promise.all(workers.map((c) => c.end()));
    }
    for (const { id } of made) {
      const [first] = await messages(id);
      expect(first).toMatchObject({ status: "captured", attempts: 1 });
      const log = await db.query("select outcome from app.message_attempts where event_id = $1", [
        first.id,
      ]);
      expect(log.rows).toEqual([{ outcome: "captured" }]);
    }
  });

  test("the reminder comes a day before, and only if the booking still stands", async () => {
    const [kept, dropped] = [await booking(12), await booking(12)];
    await run();
    expect((await cancel(dropped)).status).toBe(200);
    await run();
    const day = 86_400_000;
    const early = new Date(Date.parse(kept.startsAt) - day - 60_000);
    await run(early);
    expect((await messages(kept.id))[1].status).toBe("queued");
    await run(new Date(Date.parse(kept.startsAt) - day + 60_000));
    expect((await messages(kept.id))[1]).toMatchObject({
      status: "captured",
      subject: "Tomorrow at Maison Ember Testville",
    });
    expect((await messages(dropped.id)).map((m) => [m.topic, m.status, m.reason])).toEqual([
      ["booking.confirmed", "captured", null],
      ["booking.reminder", "skipped", "The booking is no longer confirmed."],
      ["booking.cancelled", "captured", null],
    ]);
  });

  test("a moved booking has one reminder, for the new time", async () => {
    const made = await booking(13);
    await run();
    const free = (await times(place.id, dayAhead(14), 2)).times.filter((t) => t.available);
    const moved = await rpc("move_booking", null, {
      p_token: made.token,
      p_version: made.version,
      p_starts_at: free[3]!.startsAt,
      p_guests: 3,
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    // The moment of the first reminder, then of the second.
    await run(new Date(Date.parse(made.startsAt) - 86_400_000 + 60_000));
    await run(new Date(Date.parse(free[3]!.startsAt) - 86_400_000 + 60_000));
    const reminders = (await messages(made.id)).filter((m) => m.topic === "booking.reminder");
    expect(reminders.map((m) => [m.status, m.reason])).toEqual([
      ["skipped", "The booking was changed after this was planned."],
      ["captured", null],
    ]);
    expect(reminders[1].body).toContain("3 guests");
  });

  test("a booking moved to within a day has no reminder at the old time", async () => {
    const made = await booking(11);
    const soon = (await times(place.id, dayAhead(1), 2)).times.find(
      (t) => t.available && Date.parse(t.startsAt) < Date.now() + 23 * 3_600_000,
    );
    const free = soon ?? (await times(place.id, dayAhead(0), 2)).times.findLast((t) => t.available);
    const moved = await rpc("move_booking", null, {
      p_token: made.token,
      p_version: made.version,
      p_starts_at: free!.startsAt,
      p_guests: 2,
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    await run(new Date(Date.parse(made.startsAt) - 86_400_000 + 60_000));
    const reminders = (await messages(made.id)).filter((m) => m.topic === "booking.reminder");
    expect(reminders.map((m) => [m.status, m.reason])).toEqual([
      ["skipped", "The booking was changed after this was planned."],
    ]);
  });

  test("when a guest cancels at once, only the cancellation is written", async () => {
    const made = await booking(15);
    expect((await cancel(made)).status).toBe(200);
    // The job of the local database may have been faster than this test, so both wait again.
    await db.query(
      `with again as (
         update app.outbox_events set status = 'queued', available_at = now() + interval '1 hour'
         where resource_id = $1 and topic <> 'booking.reminder' returning id)
       delete from app.captured_messages where event_id in (select id from again)`,
      [made.id],
    );
    await run(new Date(Date.now() + 2 * 3_600_000));
    const written = await messages(made.id);
    const of = (topic: string) => written.find((m) => m.topic === topic);
    expect(of("booking.cancelled").status).toBe("captured");
    expect(of("booking.confirmed")).toMatchObject({
      status: "skipped",
      reason: "A newer message replaced it.",
    });
  });

  test("a message that waited for more than a day is not written any more", async () => {
    const made = await booking(16);
    const soon = await db.query(
      `update app.outbox_events set status = 'queued', available_at = now() + interval '1 hour'
       where resource_id = $1 and topic = 'booking.confirmed' returning id`,
      [made.id],
    );
    await db.query("delete from app.captured_messages where event_id = $1", [soon.rows[0].id]);
    await run(new Date(Date.now() + 26 * 3_600_000));
    expect((await messages(made.id))[0]).toMatchObject({
      status: "skipped",
      reason: "It is too late for this message.",
    });
  });
});

describe("other messages", () => {
  test("a guest hears about an order. An order from the till tells nobody", async () => {
    const free = (await pickupTimes(place.id, dayAhead(2))).times;
    const made = (
      await order(place.id, [line(dishes.plain)], { p_pickup_at: free[4]!.startsAt }, null)
    ).body as any;
    await run();
    const [placed] = await messages(made.id);
    expect(placed).toMatchObject({ topic: "order.placed", status: "captured" });
    expect(placed.body).toContain("€10.00");
    const step = (version: number, status: string) =>
      rpc("set_order_status", manager.token, {
        p_order_id: made.id,
        p_version: version,
        p_status: status,
        p_reason: null,
      });
    for (const [version, status] of [
      [1, "accepted"],
      [2, "preparing"],
    ] as const) {
      expect((await step(version, status)).status).toBe(204);
    }
    await run();
    expect((await messages(made.id)).map((m) => m.topic)).toEqual([
      "order.placed",
      "order.accepted",
    ]);
    const quiet = await db.query(
      `select count(*)::int n from app.outbox_events e join app.orders o on o.id = e.resource_id
       where o.contact_id is null`,
    );
    expect(quiet.rows[0].n).toBe(0);
  });

  test("an offer from the waitlist is written while it is open, and not after", async () => {
    const { rows } = await db.query(
      `with guest as (
         insert into app.guest_contacts (org_id, name, email, erase_after)
         select org_id, 'Test Guest', 'guest@example.invalid', now() + interval '9 days'
         from app.locations where id = $1 returning id, org_id)
       insert into app.waitlist_entries (org_id, location_id, contact_id, party_size, local_date, earliest,
         latest, status, offered_start, offer_expires_at)
       select org_id, $1, id, 2, current_date + 5, now() + interval '5 days', now() + interval '6 days',
         'offered', now() + interval '5 days', now() + interval '20 minutes' from guest returning id`,
      [place.id],
    );
    const id = rows[0].id;
    const offer = async (dedup: string) => {
      await db.query(
        "select private.queue(org_id, location_id, 'waitlist.offered', id, id || $2) from app.waitlist_entries where id = $1",
        [id, dedup],
      );
      await run();
      return (await messages(id)).at(-1);
    };
    const open = await offer(":1");
    expect(open).toMatchObject({ status: "captured" });
    expect(open.body).toMatch(/2 guests on .+ Accept it before .+ with your private link/);
    await db.query(
      "update app.waitlist_entries set offer_expires_at = now() - interval '1 minute' where id = $1",
      [id],
    );
    expect(await offer(":2")).toMatchObject({
      status: "skipped",
      reason: "The offer is no longer open.",
    });
  });

  test("every message has a text in both languages", async () => {
    const { rows } = await db.query(
      `select t.topic, l.language, private.message_text(t.topic, l.language) as words
       from unnest(array['booking.requested', 'booking.confirmed', 'booking.changed', 'booking.reminder',
         'booking.cancelled', 'booking.expired', 'waitlist.joined', 'waitlist.offered', 'order.placed',
         'order.accepted', 'order.ready', 'order.rejected', 'order.cancelled', 'payment.refunded',
         'inquiry.received', 'message.received']) t (topic), unnest(array['en', 'nl']) l (language)`,
    );
    const holes = (words: string[]) =>
      words
        .join(" ")
        .match(/\{[a-z]+\}/g)
        ?.sort();
    for (const row of rows) expect(row.words, `${row.topic} ${row.language}`).toHaveLength(2);
    for (const { topic, words } of rows.filter((r) => r.language === "en")) {
      const dutch = rows.find((r) => r.topic === topic && r.language === "nl")!;
      expect(new Set(holes(dutch.words)), topic).toEqual(new Set(holes(words)));
    }
  });
});

describe("the daily summary", () => {
  const plan = (at: string, where: string) =>
    db.query("select private.plan_summaries($1, $2)", [at, where]);
  const planned = async (where: string) =>
    (
      await db.query(
        `select planned_at from app.outbox_events where location_id = $1 and topic = 'summary.daily'
         and planned_at > '2027-03-01' order by planned_at`,
        [where],
      )
    ).rows.map((row) => row.planned_at.toISOString());

  test("comes at 08:00 on the restaurant's clock, also when the clocks change", async () => {
    const london = await newRestaurant(db, { T1: [1, 2] }, { zone: "Europe/London" });
    // The clocks in London go forward on 28 March 2027.
    for (const at of [
      "2027-03-27T07:59:00Z",
      "2027-03-27T08:01:00Z",
      "2027-03-27T08:06:00Z",
      "2027-03-28T06:59:00Z",
      "2027-03-28T07:01:00Z",
      "2027-03-28T08:01:00Z",
      "2027-03-29T15:00:00Z",
    ]) {
      await plan(at, london.id);
    }
    expect(await planned(london.id)).toEqual([
      "2027-03-27T08:00:00.000Z",
      "2027-03-28T07:00:00.000Z",
    ]);
  });

  test("counts what is in the database", async () => {
    const own = await newRestaurant(db, TABLES, { hours: [0, 1440] });
    const made = [await booking(20, "en", own), await booking(20, "en", own)];
    const third = await booking(20, "en", own);
    await cancel(third);
    const eight = `${dayAhead(20)}T07:30:00Z`;
    await plan(eight, own.id);
    await run(eight, own.id);
    const summary = (await messages(own.id)).find((m) => m.topic === "summary.daily");
    expect(summary.status).toBe("captured");
    expect(summary.body).toContain(`Today: ${made.length} bookings for 4 guests, and 0 requests`);
    expect(summary.body).toContain("Yesterday: 0 guests came, 0 bookings were missed");
  });
});

describe("when the mail service does not answer", () => {
  let demo: { id: string; token: string };
  let london: string;
  let failed: number;

  beforeAll(async () => {
    demo = await newVisitor();
    await rpc("start_demo", demo.token, {}, fromAddress(newAddress()));
    const { rows } = await db.query(
      "select org_id from app.memberships where user_id = $1 limit 1",
      [demo.id],
    );
    london = await locationId(db, "london", rows[0].org_id);
  });

  test("four attempts, each later than the one before, then it waits for staff", async () => {
    expect(
      (
        await rpc("set_notifications_failing", demo.token, {
          p_location_id: london,
          p_failing: true,
        })
      ).status,
    ).toBe(204);
    const { rows } = await db.query(
      `select o.id, o.version, o.starts_at from app.reservations o where location_id = $1
         and status = 'confirmed' order by starts_at desc limit 1`,
      [london],
    );
    await db.query(
      `select private.queue(org_id, location_id, 'booking.changed', id, id || ':test', now() + interval '1 hour')
       from app.reservations where id = $1`,
      [rows[0].id],
    );
    const mine = async () =>
      (await messages(rows[0].id)).find((m) => m.topic === "booking.changed")!;
    const waits: number[] = [];
    // An hour ahead, so the job of the local database leaves it alone.
    let now = Date.now() + 3_601_000;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await run(new Date(now), london);
      const row = (
        await db.query(
          "select attempts, status, available_at from app.outbox_events where id = $1",
          [(await mine()).id],
        )
      ).rows[0];
      expect(row).toMatchObject({ attempts: attempt, status: attempt < 4 ? "queued" : "failed" });
      if (attempt < 4) {
        waits.push(Math.round((+row.available_at - now) / 1000));
        now = +row.available_at + 1000;
      }
    }
    for (const [i, minutes] of [1, 5, 25].entries()) {
      expect(waits[i]).toBeGreaterThanOrEqual(minutes * 48 - 1);
      expect(waits[i]).toBeLessThanOrEqual(minutes * 72 + 1);
    }
    const message = await mine();
    failed = Number(message.id);
    expect(message).toMatchObject({
      subject: null,
      reason: "The simulated mail service did not answer.",
    });
  });

  test("staff try it again, once it works, and nothing is written twice", async () => {
    const again = () =>
      rpc("retry_notification", demo.token, { p_location_id: london, p_message_id: failed });
    expect((await again()).body).toBe("queued");
    expect((await again()).body.code).toBe("not_allowed");
    await db.query("update app.outbox_events set status = 'failed' where id = $1", [failed]);
    await rpc("set_notifications_failing", demo.token, { p_location_id: london, p_failing: false });
    const replies = await Promise.all([again(), again()]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
    const list = (await rpc("get_notifications", demo.token, { p_location_id: london }))
      .body as any;
    const message = list.messages.find((m: any) => m.id === failed);
    expect(message).toMatchObject({ status: "captured", to: "g***@example.invalid" });
    expect(message.log.at(-1).outcome).toBe("captured");
  });

  test("the public restaurants cannot be made to fail", async () => {
    const reply = await rpc("set_notifications_failing", manager.token, {
      p_location_id: place.id,
      p_failing: true,
    });
    expect(reply.body.code).toBe("not_allowed");
    await db.query("update app.locations set messages_fail = true where id = $1", [place.id]);
    const made = await booking(18);
    await run();
    expect((await messages(made.id))[0].status).toBe("captured");
    await db.query("update app.locations set messages_fail = false where id = $1", [place.id]);
  });
});

test("only owners and managers of the restaurant read or repeat messages", async () => {
  expect((await inbox()).status).toBe(200);
  expect((await inbox(server)).body.code).toBe("forbidden");
  const paris = await locationId(db, "paris");
  expect((await inbox(manager, paris)).body.code).toBe("not_found");
  const { rows } = await db.query(
    "select id from app.outbox_events where location_id = $1 limit 1",
    [place.id],
  );
  for (const [who, where, code] of [
    [server, place.id, "forbidden"],
    [manager, paris, "not_found"],
  ] as const) {
    const reply = await rpc("retry_notification", who.token, {
      p_location_id: where,
      p_message_id: Number(rows[0].id),
    });
    expect(reply.body.code).toBe(code);
  }
  for (const name of ["run_messages", "plan_summaries"]) {
    expect((await rpc(name, null, {})).status).toBe(404);
  }
  const visitor = await rpc("get_notifications", null, { p_location_id: place.id });
  expect(visitor.status).toBeGreaterThanOrEqual(401);
});
