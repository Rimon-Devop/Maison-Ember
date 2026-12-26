import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { dayAhead, newRestaurant, retire } from "./booking-support";
import {
  API_URL,
  fromAddress,
  hire,
  newAddress,
  newPerson,
  openDatabase,
  type Person,
  PUBLISHABLE_KEY,
  rpc,
} from "./support";

/** Requests that no page of the site would send. */
let db: Client;
let visitor: Person;
beforeAll(async () => {
  db = await openDatabase();
  visitor = await newPerson("visitor");
});
afterAll(async () => {
  await retire(db);
  await db.end();
});

const post = (name: string, body: string, headers: Record<string, string> = {}) =>
  fetch(`${API_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY, "content-type": "application/json", ...headers },
    body,
  });
/** What an error may never tell: queries, places in the code, paths or how the server is built. */
const INSIDE = /select |insert |update .* set|PL\/pgSQL|stack|\/var\/|postgres:\/\/|line \d+/i;

test.each(["visitor", "owner"])(
  "nonsense from a %s gets a safe error everywhere",
  async (who) => {
    const place = await newRestaurant(db, { T1: [1, 4] });
    const sender = async () => {
      const person = await newPerson(who);
      if (who === "owner") await hire(db, person, "owner", "");
      return person;
    };
    let person = await sender();
    const { rows } = await db.query<{ name: string; names: string[] | null; types: string[] }>(
      `select p.proname as name, p.proargnames[1:p.pronargs] as names,
       array(select format_type(t, null) from unnest(p.proargtypes) t) as types
     from pg_proc p where p.pronamespace = 'api'::regnamespace order by 1`,
    );
    expect(rows.length).toBeGreaterThan(80);
    const nonsense = [
      null,
      "' or 1=1; drop table app.orders; --",
      "\u202e<script>alert(1)</script>",
      -1,
      99999999999999,
      [],
      [[[[]]]],
      { __proto__: null, role: "owner" },
      "x".repeat(20_000),
    ];
    const plausible: Record<string, unknown> = {
      uuid: randomUUID(),
      integer: 1,
      bigint: 1,
      smallint: 1,
      numeric: 1,
      boolean: true,
      date: dayAhead(1),
      jsonb: {},
      "timestamp with time zone": new Date().toISOString(),
      "uuid[]": [place.id],
      "text[]": ["x"],
    };
    const trouble: string[] = [];
    const statuses: Record<number, number> = {};
    for (const { name, names, types } of rows) {
      // These create something real for the person who calls them. They have tests of their own.
      if (["start_demo", "reset_demo", "end_demo"].includes(name)) continue;
      // One bad value at a time. Believable ones in the other places let the request get further.
      const believable = Object.fromEntries(
        (names ?? []).map((key, i) => [
          key,
          key.includes("location") ? place.id : (plausible[types[i] ?? ""] ?? "x"),
        ]),
      );
      const bodies = [
        believable,
        ...(names ?? []).flatMap((key) =>
          nonsense.map((value) => ({ ...believable, [key]: value })),
        ),
      ];
      const replies = await Promise.all(
        bodies.map((body) => rpc(name, person.token, body, fromAddress(newAddress()))),
      );
      // Some functions end the session of the person who calls them. The next one needs a new person.
      if ((await rpc("get_my_access", person.token)).status === 401) person = await sender();
      for (const { status, body } of replies) {
        statuses[status] = (statuses[status] ?? 0) + 1;
        const text = JSON.stringify(body) ?? "";
        if (status >= 500 && status !== 503)
          trouble.push(`${name} ${status} ${text.slice(0, 200)}`);
        if (status >= 400 && INSIDE.test(text)) trouble.push(`${name} tells ${text.slice(0, 200)}`);
      }
    }
    // Otherwise the requests stopped at the door and the test shows nothing.
    expect(statuses[400]).toBeGreaterThan(1000);
    expect(statuses[200]).toBeGreaterThan(20);
    expect(trouble).toEqual([]);
    const { rows: left } = await db.query("select to_regclass('app.orders')::text as orders");
    expect(left[0].orders).toBe("app.orders");
  },
  120_000,
);

describe("the shape of a request", () => {
  test("broken JSON, another content type and a huge body change nothing", async () => {
    expect((await post("quote_order", '{"p_location_id": ')).status).toBe(400);
    expect([400, 415]).toContain(
      (await post("quote_order", "<order/>", { "content-type": "application/xml" })).status,
    );
    const huge = JSON.stringify({ p_display_name: "x".repeat(5_000_000) });
    const reply = await post("update_my_profile", huge, {
      authorization: `Bearer ${visitor.token}`,
    });
    expect(reply.status).toBeGreaterThanOrEqual(400);
    expect(reply.status).toBeLessThan(500);
    const { rows } = await db.query(
      "select max(length(display_name)) as longest from app.profiles",
    );
    expect(Number(rows[0].longest)).toBeLessThanOrEqual(80);
  });

  test("a function that changes data cannot be called by opening an address", async () => {
    const reply = await fetch(`${API_URL}/rest/v1/rpc/update_my_profile?p_display_name=Owned`, {
      headers: { apikey: PUBLISHABLE_KEY, authorization: `Bearer ${visitor.token}` },
    });
    expect([400, 405]).toContain(reply.status);
  });

  test("a page of another site gets no cookies and no way to use somebody's session", async () => {
    const reply = await fetch(`${API_URL}/rest/v1/rpc/update_my_profile`, {
      method: "OPTIONS",
      headers: {
        origin: "https://attacker.invalid",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(reply.headers.get("access-control-allow-credentials")).not.toBe("true");
    // Without the token, which only the site's own storage holds, the request does nothing.
    const bare = await post("update_my_profile", '{"p_display_name":"Owned"}', {
      origin: "https://attacker.invalid",
    });
    expect([401, 403]).toContain(bare.status);
    expect(bare.headers.get("set-cookie")).toBeNull();
  });

  test("tables of the application and system lists are not reachable", async () => {
    for (const schema of ["app", "private", "auth", "public", "pg_catalog"]) {
      const reply = await fetch(`${API_URL}/rest/v1/orders?select=*`, {
        headers: { apikey: PUBLISHABLE_KEY, "accept-profile": schema },
      });
      expect(reply.status, schema).toBeGreaterThanOrEqual(400);
    }
  });
});
