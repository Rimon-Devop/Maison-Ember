import { randomBytes, randomUUID } from "node:crypto";
import type { Client } from "pg";
import { fromAddress, newAddress, openDatabase, rpc } from "./support";

export interface TestRestaurant {
  id: string;
  slug: string;
  /** Table codes to IDs. */
  tables: Record<string, string>;
}

const made: string[] = [];

/** A published restaurant of the public group, open every day, with the tables a test needs. */
export async function newRestaurant(
  db: Client,
  tables: Record<string, [min: number, max: number]>,
  options: { zone?: string; hours?: [number, number]; manual?: boolean; published?: boolean } = {},
): Promise<TestRestaurant> {
  const slug = `book-${randomBytes(5).toString("hex")}`;
  const [open, close] = options.hours ?? [720, 1440];
  const { rows } = await db.query(
    `insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, intro, access_note,
       published, first_published_at, confirm_manually)
     select id, $1, 'Test Ember', 'Testville', 'EUR', $2, 'en-GB', 'A room.', 'Step-free.', $4, now(), $3
     from app.organizations where kind = 'portfolio' returning id, org_id`,
    [slug, options.zone ?? "Europe/Paris", options.manual ?? false, options.published ?? true],
  );
  const { id, org_id } = rows[0];
  made.push(id);
  await db.query(
    `insert into app.service_periods (org_id, location_id, day_of_week, start_minute, end_minute)
     select $1, $2, d, $3, $4 from generate_series(0, 6) d`,
    [org_id, id, open, close],
  );
  const area = await db.query(
    "insert into app.dining_areas (org_id, location_id, name) values ($1, $2, 'Room') returning id",
    [org_id, id],
  );
  const ids: Record<string, string> = {};
  for (const [code, [min, max]] of Object.entries(tables)) {
    const table = await db.query(
      `insert into app.dining_tables (org_id, location_id, area_id, code, min_guests, max_guests, shape, x, y)
       values ($1, $2, $3, $4, $5, $6, 'round', 0, 0) returning id`,
      [org_id, id, area.rows[0].id, code, min, max],
    );
    ids[code] = table.rows[0].id;
  }
  return { id, slug, tables: ids };
}

/** Takes this file's restaurants off the public site. Other test files may still use theirs. */
export const retire = (db: Client) =>
  db.query("update app.locations set published = false, archived_at = now() where id = any ($1)", [
    made,
  ]);

export async function join(
  db: Client,
  place: TestRestaurant,
  codes: string[],
  min: number,
  max: number,
) {
  const { rows } = await db.query(
    `insert into app.table_groups (org_id, location_id, min_guests, max_guests)
     select org_id, id, $2, $3 from app.locations where id = $1 returning id`,
    [place.id, min, max],
  );
  await db.query(
    `insert into app.table_group_members (location_id, group_id, table_id)
     select $1, $2, unnest($3::uuid[])`,
    [place.id, rows[0].id, codes.map((code) => place.tables[code])],
  );
}

/** The local date some days ahead in the restaurant's zone. */
export function dayAhead(days: number, zone = "Europe/Paris"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    Date.now() + days * 86_400_000,
  );
}

export interface Time {
  startsAt: string;
  label: string;
  available: boolean;
}

export async function times(place: string, date: string, guests: number) {
  const reply = await rpc(
    "find_times",
    null,
    { p_location_id: place, p_date: date, p_guests: guests },
    fromAddress(newAddress()),
  );
  if (reply.status !== 200) throw new Error(JSON.stringify(reply.body));
  return reply.body as { times: Time[]; reason: string | null; timeZone: string };
}

export async function book(
  place: string,
  startsAt: string,
  guests: number,
  more: Record<string, unknown> = {},
  token: string | null = null,
) {
  return rpc(
    "create_booking",
    token,
    {
      p_location_id: place,
      p_starts_at: startsAt,
      p_guests: guests,
      p_name: "Test Guest",
      p_email: "guest@example.invalid",
      p_phone: null,
      p_note: null,
      p_agreed: true,
      p_key: randomUUID(),
      ...more,
    },
    fromAddress(newAddress()),
  );
}

/** The database has the last word: no two active rows may share a table and a moment. */
export async function overlaps(db: Client): Promise<number> {
  const { rows } = await db.query(
    `select count(*)::integer as n from app.table_occupancy a join app.table_occupancy b
     on a.table_id = b.table_id and a.id < b.id and a.active and b.active and a.span && b.span`,
  );
  return rows[0].n;
}

/**
 * Runs requests that truly overlap. Assigning a table waits until every request has started, so
 * code that looks for a free table without a lock would find the same one each time.
 */
export async function atOnce<T>(requests: (() => Promise<T>)[]): Promise<T[]> {
  const gate = await openDatabase();
  try {
    await gate.query("begin; lock table app.table_occupancy in share row exclusive mode");
    const replies = Promise.all(requests.map((request) => request()));
    await new Promise((resolve) => setTimeout(resolve, 600));
    await gate.query("commit");
    return await replies;
  } finally {
    await gate.end();
  }
}
