import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { locationId, openDatabase } from "./support";

/** The link primitives are not callable from a browser yet, so these tests use the database. */
let db: Client;
let org: string;
let london: string;
beforeAll(async () => {
  db = await openDatabase();
  london = await locationId(db, "london");
  org = (await db.query("select org_id from app.locations where id = $1", [london])).rows[0].org_id;
});
afterAll(() => db.end());

const issue = async (resource: string, time = "1 day"): Promise<string> =>
  (
    await db.query("select private.issue_guest_token($1, $2, 'reservation', $3, $4::interval) t", [
      org,
      london,
      resource,
      time,
    ])
  ).rows[0].t;

async function redeem(token: string | null, type = "reservation", address: string = randomUUID()) {
  await db.query("select set_config('request.headers', $1, false)", [
    JSON.stringify({ "cf-connecting-ip": address }),
  ]);
  return (await db.query("select * from private.redeem_guest_token($1, $2)", [token, type])).rows;
}

test("a link opens exactly one record at one branch", async () => {
  const resource = randomUUID();
  const token = await issue(resource);
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(await redeem(token)).toEqual([
    { org_id: org, location_id: london, resource_id: resource },
  ]);
  expect(await redeem(token, "order")).toEqual([]);
});

test("the stored row does not contain the token or a plain hash of it", async () => {
  const token = await issue(randomUUID());
  const { rows } = await db.query(
    `select count(*)::int n from private.guest_access_tokens t
     where t::text like '%' || $1 || '%' or t.secret_hash = extensions.digest($1, 'sha256')`,
    [token],
  );
  expect(rows[0].n).toBe(0);
});

test("wrong, expired, replaced and malformed links open nothing", async () => {
  const resource = randomUUID();
  const first = await issue(resource);
  const second = await issue(resource);
  expect(await redeem(first)).toEqual([]);
  expect(await redeem(second)).toHaveLength(1);
  await db.query(
    "update private.guest_access_tokens set expires_at = now() - interval '1 second' where resource_id = $1",
    [resource],
  );
  expect(await redeem(second)).toEqual([]);
  for (const bad of [null, "", resource, "A".repeat(43), `${second}x`, "' or 1=1 --"]) {
    expect(await redeem(bad)).toEqual([]);
  }
});

test("guessing is limited per address, and failed guesses count", async () => {
  const token = await issue(randomUUID());
  for (let i = 0; i < 60; i += 1)
    expect(await redeem("B".repeat(43), "reservation", "guesser")).toEqual([]);
  await expect(redeem(token, "reservation", "guesser")).rejects.toThrow("rate_limited");
  expect(await redeem(token)).toHaveLength(1);
});

test("links cannot last longer than 370 days", async () => {
  await expect(issue(randomUUID(), "371 days")).rejects.toThrow("out of range");
  await expect(issue(randomUUID(), "-1 day")).rejects.toThrow("out of range");
});
