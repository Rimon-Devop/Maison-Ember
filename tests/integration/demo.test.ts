import type { Client } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import {
  auth,
  fromAddress,
  locationId,
  newAddress,
  newPerson,
  newVisitor,
  openDatabase,
  rest,
  rpc,
} from "./support";

let db: Client;
beforeAll(async () => void (db = await openDatabase()));
afterAll(() => db.end());
beforeEach(async () => {
  // Each test starts with free demo places.
  await db.query("update app.demo_sessions set expires_at = now() - interval '1 second'");
  await db.query("select private.purge_expired_demos(100)");
});

async function startDemo() {
  const visitor = await newVisitor();
  const reply = await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
  if (reply.status !== 200) throw new Error(`start_demo: ${reply.status}`);
  const { rows } = await db.query("select org_id from app.demo_sessions where user_id = $1", [
    visitor.id,
  ]);
  const orgId: string = rows[0].org_id;
  return { ...visitor, orgId, london: await locationId(db, "london", orgId) };
}
type Demo = Awaited<ReturnType<typeof startDemo>>;
const staff = async (demo: Demo) =>
  (await rpc("list_staff", demo.token, { p_location_id: demo.london })).body;
const switchTo = (demo: Demo, role: string, slug = "london") =>
  rpc("switch_demo_role", demo.token, { p_role: role, p_location_slug: slug });

test("a visitor gets a private copy with owner rights and invented colleagues", async () => {
  const demo = await startDemo();
  const { body } = await rpc("my_access", demo.token);
  expect(body.map((b: { slug: string }) => b.slug)).toEqual(["london", "paris", "amsterdam"]);
  expect(
    body.every((b: { is_demo: boolean; role: string }) => b.is_demo && b.role === "owner"),
  ).toBe(true);
  expect((await staff(demo)).map((s: { display_name: string }) => s.display_name)).toEqual([
    "You",
    "Imogen Vale",
    "Tomas Rell",
    "Adaeze Orrin",
  ]);
  // The public site must not start listing demo branches.
  expect((await rest("public_locations", demo.token)).body).toHaveLength(3);
});

test("two demos cannot read, change or reset each other, even with copied IDs", async () => {
  const [one, two] = [await startDemo(), await startDemo()];
  const target = (await staff(two))[1];
  for (const location of [two.london, one.london]) {
    const reply = await rpc("set_staff_role", one.token, {
      p_location_id: location,
      p_membership_id: target.membership_id,
      p_role: "host",
    });
    expect(reply.status).toBe(404);
  }
  expect((await rpc("list_staff", one.token, { p_location_id: two.london })).status).toBe(404);
  const seen = await rest(`audit_events?resource_id=eq.${two.orgId}`, one.token);
  expect([seen.status, seen.body]).toEqual([200, []]);

  const before = await staff(two);
  expect((await rpc("reset_demo", one.token)).status).toBe(204);
  expect((await rpc("end_demo", one.token)).status).toBe(204);
  expect(await staff(two)).toEqual(before);
  expect((await rpc("my_access", one.token)).body).toEqual([]);
});

test("demo rights do not reach the public restaurant, and the reverse", async () => {
  const demo = await startDemo();
  const publicLondon = await locationId(db, "london");
  expect((await rpc("list_staff", demo.token, { p_location_id: publicLondon })).status).toBe(404);
  expect((await rpc("open_guest_account", demo.token)).body.code).toBe("confirmed_email_required");
  const real = await newPerson("real");
  expect((await rpc("start_demo", real.token)).status).toBe(403);
  expect(
    (await rpc("switch_demo_role", real.token, { p_role: "owner", p_location_slug: "london" }))
      .status,
  ).toBe(404);
});

test("switching role applies real limits and can be undone", async () => {
  const demo = await startDemo();
  expect((await switchTo(demo, "kitchen", "paris")).status).toBe(204);
  const { body } = await rpc("my_access", demo.token);
  expect(body.map((b: { slug: string; role: string }) => [b.slug, b.role])).toEqual([
    ["paris", "kitchen"],
  ]);
  expect((await rpc("list_staff", demo.token, { p_location_id: demo.london })).status).toBe(404);
  expect((await switchTo(demo, "superuser")).status).toBe(400);
  expect((await switchTo(demo, "host", "berlin")).status).toBe(404);
  expect((await switchTo(demo, "owner")).status).toBe(204);
  expect((await staff(demo)).length).toBe(4);
});

test("reset restores the starting data but not the time or change limits", async () => {
  const demo = await startDemo();
  const host = (await staff(demo)).find((s: { role: string }) => s.role === "host");
  await rpc("set_staff_role", demo.token, {
    p_location_id: demo.london,
    p_membership_id: host.membership_id,
  });
  expect(await staff(demo)).toHaveLength(3);
  const before = (await rpc("my_demo", demo.token)).body[0];
  await rpc("reset_demo", demo.token);
  demo.london = await locationId(db, "london", demo.orgId);
  expect(await staff(demo)).toHaveLength(4);
  expect((await rpc("my_demo", demo.token)).body[0]).toEqual({
    expires_at: before.expires_at,
    writes_left: before.writes_left - 1,
  });
});

test("changes stop at the limit without a partial effect", async () => {
  const demo = await startDemo();
  await db.query("update app.demo_sessions set write_count = write_limit - 3 where org_id = $1", [
    demo.orgId,
  ]);
  const replies = await Promise.all(Array.from({ length: 8 }, () => switchTo(demo, "owner")));
  expect(replies.filter((r) => r.status === 204)).toHaveLength(3);
  expect(replies.filter((r) => r.status === 429 && r.body.code === "demo_limit")).toHaveLength(5);
  const { rows } = await db.query(
    "select count(*)::int n from app.audit_events where org_id = $1 and action = 'demo.role_switched'",
    [demo.orgId],
  );
  expect(rows[0].n).toBe(3);
});

test("expiry stops access at once, and cleanup removes only that demo", async () => {
  const [old, current] = [await startDemo(), await startDemo()];
  await db.query(
    "update app.demo_sessions set expires_at = now() - interval '1 second' where org_id = $1",
    [old.orgId],
  );
  expect((await rpc("my_access", old.token)).body).toEqual([]);
  expect((await rpc("reset_demo", old.token)).body.code).toBe("no_demo");
  const portfolio =
    "select count(*)::int n from app.locations l join app.organizations o on o.id = l.org_id where o.kind = 'portfolio'";
  const before = (await db.query(portfolio)).rows;
  expect((await db.query("select private.purge_expired_demos() n")).rows[0].n).toBe(1);
  expect(
    (await db.query("select 1 from app.organizations where id = $1", [old.orgId])).rowCount,
  ).toBe(0);
  expect((await db.query("select 1 from auth.users where id = $1", [old.id])).rowCount).toBe(0);
  expect((await db.query(portfolio)).rows).toEqual(before);
  expect(await staff(current)).toHaveLength(4);
});

test("cleanup refuses to touch the public restaurant", async () => {
  await expect(
    db.query("select private.delete_demo(id) from app.organizations where kind = 'portfolio'"),
  ).rejects.toThrow("not a demo organisation");
});

test("one visitor starting many times at once gets one demo", async () => {
  const visitor = await newVisitor();
  const headers = fromAddress(newAddress());
  const replies = await Promise.all(
    Array.from({ length: 10 }, () => rpc("start_demo", visitor.token, {}, headers)),
  );
  expect(new Set(replies.map((r) => `${r.status} ${r.body}`)).size).toBe(1);
  const { rowCount } = await db.query("select 1 from app.demo_sessions where user_id = $1", [
    visitor.id,
  ]);
  expect(rowCount).toBe(1);
});

test("one address may start three demos an hour", async () => {
  const headers = fromAddress(newAddress());
  const results: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const visitor = await newVisitor();
    results.push((await rpc("start_demo", visitor.token, {}, headers)).status);
  }
  expect(results).toEqual([200, 200, 200, 429]);
});

test("the last place goes to one visitor and the others hear that the demo is full", async () => {
  // Fill 39 of the 40 places directly, then race six visitors for the last one.
  await db.query(
    `with u as (insert into auth.users (id, is_anonymous, instance_id, aud, role)
         select gen_random_uuid(), true, '00000000-0000-0000-0000-000000000000', 'authenticated',
           'authenticated' from generate_series(1, 39) returning id),
       o as (insert into app.organizations (name, slug, kind)
         select 'Filler', 'filler-' || id, 'demo' from u returning id, slug)
     insert into app.demo_sessions (org_id, user_id, expires_at)
       select o.id, u.id, now() + interval '1 hour' from o join u on o.slug = 'filler-' || u.id`,
  );
  const visitors = await Promise.all(Array.from({ length: 6 }, () => newVisitor()));
  const replies = await Promise.all(
    visitors.map((v) => rpc("start_demo", v.token, {}, fromAddress(newAddress()))),
  );
  expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
  expect(replies.filter((r) => r.status === 503 && r.body.code === "demo_full")).toHaveLength(5);
});

test("a visitor who signs out loses the demo at once", async () => {
  const demo = await startDemo();
  await auth("logout", {}, { token: demo.token });
  expect((await rpc("my_access", demo.token)).status).toBe(401);
});
