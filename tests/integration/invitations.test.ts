import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  auth,
  enrol,
  fromAddress,
  hire,
  locationId,
  newAddress,
  newEmail,
  newPerson,
  newVisitor,
  openDatabase,
  passSecondStep,
  type Person,
  rest,
  rpc,
  signIn,
  totp,
  verifyCode,
} from "./support";

let db: Client;
let org: string;
let london: string;
let paris: string;
let owner: Person;
let manager: Person;
let managerMember: string;
beforeAll(async () => {
  db = await openDatabase();
  london = await locationId(db, "london");
  paris = await locationId(db, "paris");
  org = (await db.query("select org_id from app.locations where id = $1", [london])).rows[0].org_id;
  owner = await newPerson("owner");
  await hire(db, owner, "owner", "london");
  manager = await newPerson("manager");
  managerMember = await hire(db, manager, "manager", "london");
});
afterAll(() => db.end());

const invite = (by: Person, email: string, role = "host", at = london, refund = false) =>
  rpc("invite_staff", by.token, {
    p_location_id: at,
    p_display_name: "New Colleague",
    p_email: email,
    p_role: role,
    p_can_refund: refund,
  });
const preview = (who: Person, token: string) =>
  rpc("preview_invitation", who.token, { p_token: token });
const accept = (who: { token: string }, token: string) =>
  rpc("accept_invitation", who.token, { p_token: token });
const roles = async (who: Person) =>
  (await rpc("my_access", who.token)).body.map((row: { slug: string; role: string }) => [
    row.slug,
    row.role,
  ]);

describe("invitations", () => {
  test("the invited person joins once, with exactly the offered role", async () => {
    const guest = await newPerson("guest");
    const link = (await invite(manager, ` ${guest.email.toUpperCase()} `)).body;
    expect(link).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await preview(guest, link)).body).toEqual([
      { restaurant: "Ember House", city: "London", role: "host", right_account: true },
    ]);
    const replies = await Promise.all(Array.from({ length: 5 }, () => accept(guest, link)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 404, 404, 404, 404]);
    expect(await roles(guest)).toEqual([["london", "host"]]);
    expect((await preview(guest, link)).body).toEqual([]);
    const { body } = await rest(
      "audit_events?action=eq.staff.joined&limit=1&order=id.desc",
      owner.token,
    );
    expect(body[0]).toMatchObject({ actor_user_id: guest.id, summary: { to: "host" } });
    expect(JSON.stringify(body)).not.toContain(guest.email);
  });

  test("a stolen link does not work for anyone else", async () => {
    const guest = await newPerson("guest");
    const thief = await newPerson("thief");
    const link = (await invite(owner, guest.email)).body;
    expect((await preview(thief, link)).body[0].right_account).toBe(false);
    expect((await accept(thief, link)).status).toBe(403);
    expect((await accept(await newVisitor(), link)).status).toBe(403);
    expect(await roles(thief)).toEqual([]);
    const { rows } = await db.query(
      "select count(*)::int n from app.staff_invitations i where i::text like '%' || $1 || '%'",
      [link],
    );
    expect(rows[0].n).toBe(0);
  });

  test("withdrawn, replaced, expired and unknown links stop working", async () => {
    const guest = await newPerson("guest");
    const first = (await invite(owner, guest.email)).body;
    const second = (await invite(owner, guest.email)).body;
    expect((await accept(guest, first)).status).toBe(404);
    const open = (
      await rpc("list_invitations", owner.token, { p_location_id: london })
    ).body.filter((row: { email: string }) => row.email === guest.email);
    expect(open).toHaveLength(1);
    const revoke = (at: string) =>
      rpc("revoke_invitation", owner.token, {
        p_location_id: at,
        p_invitation_id: open[0].invitation_id,
      });
    expect((await revoke(paris)).status).toBe(404);
    expect((await revoke(london)).status).toBe(204);
    expect((await accept(guest, second)).status).toBe(404);
    const third = (await invite(owner, guest.email)).body;
    await db.query("update app.staff_invitations set expires_at = now() where email = $1", [
      guest.email,
    ]);
    expect((await accept(guest, third)).status).toBe(404);
    for (const bad of [null, "", "A".repeat(43), "' or true --"]) {
      expect((await rpc("accept_invitation", guest.token, { p_token: bad })).status).toBe(404);
    }
    expect(await roles(guest)).toEqual([]);
  });

  test("a manager cannot invite managers, grant refunds or invite elsewhere", async () => {
    expect((await invite(manager, newEmail("x"), "manager")).status).toBe(403);
    expect((await invite(manager, newEmail("x"), "cashier", london, true)).status).toBe(403);
    expect((await invite(manager, newEmail("x"), "host", paris)).status).toBe(404);
    expect((await invite(owner, newEmail("x"), "owner")).status).toBe(400);
    const pending = await invite(owner, newEmail("pending"), "manager");
    expect(pending.status).toBe(200);
    const row = (await rpc("list_invitations", manager.token, { p_location_id: london })).body.find(
      (item: { role: string }) => item.role === "manager",
    );
    const reply = await rpc("revoke_invitation", manager.token, {
      p_location_id: london,
      p_invitation_id: row.invitation_id,
    });
    expect(reply.status).toBe(403);
    const host = await newPerson("host");
    await hire(db, host, "host", "london");
    expect((await invite(host, newEmail("x"))).status).toBe(403);
    expect((await rpc("list_invitations", host.token, { p_location_id: london })).status).toBe(403);
  });

  test("an invitation dies with the authority of the person who sent it", async () => {
    const leaving = await newPerson("leaving");
    const member = await hire(db, leaving, "manager", "london");
    const guest = await newPerson("guest");
    const link = (await invite(leaving, guest.email)).body;
    await rpc("set_staff_role", owner.token, {
      p_location_id: london,
      p_membership_id: member,
      p_role: "server",
    });
    expect((await accept(guest, link)).status).toBe(404);
  });

  test("an invitation cannot change a role someone already has", async () => {
    const link = (await invite(owner, manager.email, "host")).body;
    expect((await accept(manager, link)).status).toBe(409);
    expect(await roles(manager)).toEqual([["london", "manager"]]);
    const self = (await invite(manager, owner.email, "host")).body;
    expect((await accept(owner, self)).status).toBe(409);
  });

  test("bad details get field messages", async () => {
    for (const email of ["", "a", "a@b", "a b@c.de", "a@b.c\n", `${"x".repeat(250)}@b.de`]) {
      const reply = await invite(owner, email);
      expect(reply.status, email).toBe(400);
      expect(JSON.parse(reply.body.details).fieldErrors).toHaveProperty("email");
    }
  });

  test("a demo accepts invented addresses only, and its links open nothing", async () => {
    const visitor = await newVisitor();
    await rpc("start_demo", visitor.token, {}, fromAddress(newAddress()));
    const at = (await rpc("my_access", visitor.token)).body[0].location_id;
    const demo = { ...visitor, email: "", password: "", refresh: "" };
    expect((await invite(demo, "real.person@example.com", "host", at)).status).toBe(400);
    const guest = await newPerson("guest");
    const link = await invite(demo, guest.email, "host", at);
    expect(link.status).toBe(200);
    expect((await accept(guest, link.body)).status).toBe(404);
    // Reset and end both clear the invitations.
    expect((await rpc("reset_demo", visitor.token)).status).toBe(204);
    expect((await rpc("end_demo", visitor.token)).status).toBe(204);
  });

  test("old invitations are deleted with their email address", async () => {
    const email = newEmail("old");
    await invite(owner, email);
    await db.query(
      "update app.staff_invitations set revoked_at = now() - interval '31 days' where email = $1",
      [email],
    );
    await db.query("select private.purge_old_invitations()");
    expect(
      (await db.query("select 1 from app.staff_invitations where email = $1", [email])).rowCount,
    ).toBe(0);
    expect((await db.query("select 1 from app.staff_invitations")).rowCount).toBeGreaterThan(0);
  });
});

describe("leaving the team", () => {
  test("removal ends access everywhere, and a return brings back only the new role", async () => {
    const person = await newPerson("mover");
    const member = await hire(db, person, "server", "london");
    await rpc("set_staff_role", owner.token, {
      p_location_id: paris,
      p_membership_id: member,
      p_role: "cashier",
    });
    expect(await roles(person)).toHaveLength(2);
    const remove = (by: Person, target = member) =>
      rpc("deactivate_staff", by.token, { p_org_id: org, p_membership_id: target });
    expect((await remove(manager)).status).toBe(404);
    expect((await remove(owner)).status).toBe(204);
    expect(await roles(person)).toEqual([]);
    expect((await remove(owner)).status).toBe(404);
    const link = (await invite(manager, person.email, "kitchen")).body;
    expect((await accept(person, link)).status).toBe(204);
    expect(await roles(person)).toEqual([["london", "kitchen"]]);
  });

  test("an owner cannot be removed", async () => {
    const { rows } = await db.query("select id from app.memberships where user_id = $1", [
      owner.id,
    ]);
    const reply = await rpc("deactivate_staff", owner.token, {
      p_org_id: org,
      p_membership_id: rows[0].id,
    });
    expect(reply.status).toBe(403);
  });
});

describe("second sign-in step", () => {
  test("a manager has no staff rights until the second step is done", async () => {
    const person = await newPerson("fresh");
    await hire(db, person, "manager", "london", false, false);
    const step = async (token: string) => (await rpc("my_second_step", token)).body;
    expect(await step(person.token)).toBe("setup");
    expect(await roles(person)).toEqual([]);
    expect((await rpc("list_staff", person.token, { p_location_id: london })).status).toBe(404);
    expect((await rest("audit_events", person.token)).body).toEqual([]);

    const factor = await passSecondStep(person);
    expect(await step(person.token)).toBe("none");
    expect(await roles(person)).toEqual([["london", "manager"]]);

    // A stolen password alone is not enough afterwards.
    const thief = (await signIn(person.email, person.password)).body.access_token;
    expect(await step(thief)).toBe("verify");
    expect((await rpc("my_access", thief)).body).toEqual([]);
    const second = { factor_type: "totp", friendly_name: "Another phone" };
    expect((await auth("factors", second, { token: thief })).body.error_code).toBe(
      "insufficient_aal",
    );
    const change = { password: "a-new-long-password" };
    expect((await auth("user", change, { token: thief, method: "PUT" })).body.error_code).toBe(
      "insufficient_aal",
    );
    expect(
      (await auth(`factors/${factor.id}`, undefined, { token: thief, method: "DELETE" })).body
        .error_code,
    ).toBe("insufficient_aal");
    const wrong = totp(factor.secret) === "000000" ? "000001" : "000000";
    expect((await verifyCode(thief, factor.id, wrong)).status).toBe(422);
    expect((await rpc("my_access", thief)).body).toEqual([]);
    expect((await verifyCode(thief, factor.id, totp(factor.secret))).status).toBe(200);
    expect((await rpc("my_access", thief)).body).toHaveLength(1);
  });

  test("other roles may skip it, but must use it once they have it", async () => {
    const person = await newPerson("host");
    await hire(db, person, "host", "london");
    expect(await roles(person)).toEqual([["london", "host"]]);
    // Starting without finishing changes nothing.
    const factor = await enrol(person.token);
    expect(await roles(person)).toEqual([["london", "host"]]);
    expect((await verifyCode(person.token, factor.id, totp(factor.secret))).status).toBe(200);
    const next = (await signIn(person.email, person.password)).body.access_token;
    expect((await rpc("my_access", next)).body).toEqual([]);
  });

  test("a promotion to manager asks for it on the next request", async () => {
    const person = await newPerson("rising");
    const member = await hire(db, person, "host", "london");
    await rpc("set_staff_role", owner.token, {
      p_location_id: london,
      p_membership_id: member,
      p_role: "manager",
    });
    expect((await rpc("my_second_step", person.token)).body).toBe("setup");
    expect(await roles(person)).toEqual([]);
    expect(managerMember).not.toBe(member);
  });
});
