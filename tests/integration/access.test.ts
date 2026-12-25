import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  claimsOf,
  hire,
  locationId,
  newPerson,
  openDatabase,
  type Person,
  rest,
  rpc,
} from "./support";

/** The matrix from ADR-003, written out by hand so a wrong seed row fails here. */
const EVERYONE = ["branch.read", "content.read"];
const EXPECTED: Record<string, string[]> = {
  owner: [
    ...EVERYONE,
    "audit.read",
    "branch.write",
    "content.write",
    "events.quote",
    "events.write",
    "floor.read",
    "guest_contact.read",
    "guest_contact.read_minimal",
    "kitchen.read",
    "kitchen.write",
    "orders.write",
    "refund.write",
    "reports.read",
    "reservations.write",
    "staff.manage",
    "stock.write",
    "stock_reports.read",
    "tender.write",
    "vouchers.redeem",
    "vouchers.write",
  ],
  manager: [],
  host: [
    ...EVERYONE,
    "events.write",
    "floor.read",
    "guest_contact.read_minimal",
    "reservations.write",
  ],
  server: [...EVERYONE, "floor.read", "kitchen.read", "orders.write"],
  cashier: [...EVERYONE, "orders.write", "tender.write", "vouchers.redeem"],
  kitchen: [...EVERYONE, "kitchen.read", "kitchen.write"],
  inventory: [...EVERYONE, "stock.write", "stock_reports.read"],
  content: [...EVERYONE, "content.write"],
};
EXPECTED.manager = EXPECTED.owner ?? [];
const ROLES = Object.keys(EXPECTED);

let db: Client;
let london: string;
let paris: string;
const people: Record<string, Person> = {};
const members: Record<string, string> = {};
let parisHost: string;
const token = (role: string) => people[role]?.token ?? "";

beforeAll(async () => {
  db = await openDatabase();
  london = await locationId(db, "london");
  paris = await locationId(db, "paris");
  for (const role of ROLES) {
    const person = await newPerson(role);
    people[role] = person;
    members[role] = await hire(db, person, role, "london");
  }
  parisHost = await hire(db, await newPerson("paris-host"), "host", "paris");
});
afterAll(() => db.end());

describe("branch scope and capabilities", () => {
  test.each(ROLES)("%s has exactly the approved capabilities", async (role) => {
    const { body } = await rpc("my_access", token(role));
    expect(body.map((row: { slug: string }) => row.slug)).toEqual(
      role === "owner" ? ["london", "paris", "amsterdam"] : ["london"],
    );
    for (const branch of body) {
      expect(branch.role).toBe(role);
      expect([...branch.capabilities].sort()).toEqual([...(EXPECTED[role] ?? [])].sort());
    }
  });

  test("a cashier may refund only with the separate grant", async () => {
    const trusted = await newPerson("trusted");
    await hire(db, trusted, "cashier", "london", true);
    expect((await rpc("my_access", trusted.token)).body[0].capabilities).toContain("refund.write");
  });

  test.each(ROLES)("%s reads staff and audit only where allowed", async (role) => {
    const manages = role === "owner" || role === "manager";
    const own = await rpc("list_staff", token(role), { p_location_id: london });
    expect(own.status).toBe(manages ? 200 : 403);
    const other = await rpc("list_staff", token(role), { p_location_id: paris });
    expect(other.status).toBe(role === "owner" ? 200 : 404);
    const missing = await rpc("list_staff", token(role), { p_location_id: crypto.randomUUID() });
    expect(missing.status).toBe(404);
    if (role !== "owner") expect(other.body.message).toBe(missing.body.message);
  });
});

describe("changing roles", () => {
  const change = (actor: string, member: string | undefined, role?: string, at = london) =>
    rpc("set_staff_role", token(actor), {
      p_location_id: at,
      p_membership_id: member,
      ...(role ? { p_role: role } : {}),
    });

  test.each(ROLES)("%s cannot raise their own role", async (role) => {
    for (const wanted of ["owner", "manager"]) {
      const reply = await change(role, members[role], wanted);
      expect([400, 403]).toContain(reply.status);
    }
    const { body } = await rpc("my_access", token(role));
    expect(body[0].role).toBe(role);
  });

  test("a manager changes ordinary roles at their own branch only", async () => {
    expect((await change("manager", members.host, "server")).status).toBe(204);
    expect((await rpc("my_access", token("host"))).body[0].role).toBe("server");
    expect((await change("manager", members.host, "host")).status).toBe(204);
    expect((await change("manager", members.host, "manager")).status).toBe(403);
    expect((await change("manager", members.owner, "host")).status).toBe(403);
    expect((await change("manager", members.owner)).status).toBe(403);
    expect((await change("manager", parisHost, "server", paris)).status).toBe(404);
    // Reaching into another branch through one's own branch is refused too.
    expect((await change("manager", parisHost, "server")).status).toBe(404);
  });

  test("a manager cannot grant refunds", async () => {
    const reply = await rpc("set_staff_role", token("manager"), {
      p_location_id: london,
      p_membership_id: members.cashier,
      p_role: "cashier",
      p_can_refund: true,
    });
    expect(reply.status).toBe(403);
  });

  test("removal takes effect on the next request and is recorded", async () => {
    const leaver = await newPerson("leaver");
    const member = await hire(db, leaver, "server", "london");
    expect((await change("owner", member)).status).toBe(204);
    expect((await rpc("my_access", leaver.token)).body).toEqual([]);
    const { body } = await rest(
      `audit_events?resource_id=eq.${member}&order=id.desc`,
      token("manager"),
    );
    expect(body).toMatchObject([
      {
        action: "staff.role_changed",
        actor_user_id: people.owner?.id,
        location_id: london,
        summary: { from: "server", to: null, canRefund: false },
      },
    ]);
  });

  test("a deactivated member and an archived branch disappear at once", async () => {
    const gone = await newPerson("gone");
    const member = await hire(db, gone, "manager", "amsterdam");
    const amsterdam = await locationId(db, "amsterdam");
    const list = () => rpc("list_staff", gone.token, { p_location_id: amsterdam });
    expect((await list()).status).toBe(200);
    await db.query(
      "update app.locations set archived_at = now(), published = false where id = $1",
      [amsterdam],
    );
    expect((await list()).status).toBe(404);
    await db.query("update app.locations set archived_at = null, published = true where id = $1", [
      amsterdam,
    ]);
    await db.query("update app.memberships set active = false where id = $1", [member]);
    expect((await list()).status).toBe(404);
  });

  test("simultaneous edits of one person leave one role and a complete record", async () => {
    const busy = await hire(db, await newPerson("contested"), "server", "london");
    const roles = ["host", "cashier", "kitchen", "inventory", "content"];
    const replies = await Promise.all(roles.map((role) => change("owner", busy, role)));
    expect(replies.map((reply) => reply.status)).toEqual(roles.map(() => 204));
    const { rows } = await db.query(
      "select summary from app.audit_events where resource_id = $1 order by id",
      [busy],
    );
    expect(rows).toHaveLength(5);
    rows.slice(1).forEach((row, index) => expect(row.summary.from).toBe(rows[index].summary.to));
  });
});

describe("audit log", () => {
  test("only owners and managers read it, each within scope", async () => {
    await rpc("set_staff_role", token("owner"), {
      p_location_id: paris,
      p_membership_id: parisHost,
      p_role: "server",
    });
    for (const role of ROLES) {
      const { body } = await rest("audit_events?select=location_id", token(role));
      const seen = new Set(body.map((row: { location_id: string }) => row.location_id));
      if (role === "owner") {
        // An owner also sees changes to the whole group, which other test files make.
        expect([...seen]).toEqual(expect.arrayContaining([london, paris]));
      } else {
        expect([...seen]).toEqual(role === "manager" ? [london] : []);
      }
    }
  });

  test("nobody can change or delete an event, not even the database owner", async () => {
    for (const sql of [
      "update app.audit_events set action = 'staff.nothing'",
      "delete from app.audit_events",
      "truncate app.audit_events",
    ]) {
      await expect(db.query(sql)).rejects.toThrow("audit events cannot be changed");
    }
    expect((await rest("audit_events?id=gt.0", token("owner"), { method: "DELETE" })).status).toBe(
      403,
    );
  });
});

describe("direct table access", () => {
  const TABLES = [
    "organizations",
    "locations",
    "profiles",
    "memberships",
    "location_memberships",
    "customers",
    "demo_sessions",
    "service_periods",
    "staff_invitations",
    "audit_events",
  ];
  const OPERATIONS = {
    read: (table: string) => `select * from app.${table}`,
    insert: (table: string) => `insert into app.${table} default values`,
    update: (table: string) =>
      `update app.${table} set ${table === "audit_events" ? "occurred_at" : "created_at"} = now()`,
    delete: (table: string) => `delete from app.${table}`,
  };

  async function as(role: string, sql: string, widenGrants: boolean) {
    await db.query("begin");
    try {
      if (widenGrants) {
        await db.query(
          "grant select, insert, update, delete on all tables in schema app to authenticated, anon",
        );
      }
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        role === "anon" ? "" : JSON.stringify(claimsOf(token(role))),
      ]);
      await db.query(`set local role ${role === "anon" ? "anon" : "authenticated"}`);
      return await db.query(sql);
    } finally {
      await db.query("rollback");
    }
  }

  test.each(["anon", ...ROLES])("%s has no direct table rights", async (role) => {
    for (const table of TABLES) {
      for (const [operation, sql] of Object.entries(OPERATIONS)) {
        // Signed-in callers may query the audit log; the policy test below limits what they see.
        if (operation === "read" && table === "audit_events" && role !== "anon") continue;
        await expect(as(role, sql(table), false), sql(table)).rejects.toThrow(/permission denied/);
      }
    }
  });

  test("policies still hold if someone widens the grants by mistake", async () => {
    const count = async (role: string, table: string) =>
      (await as(role, OPERATIONS.read(table), true)).rowCount;
    for (const role of ["anon", ...ROLES]) {
      for (const table of TABLES) {
        expect((await as(role, OPERATIONS.update(table), true)).rowCount, `${role} ${table}`).toBe(
          0,
        );
        expect((await as(role, OPERATIONS.delete(table), true)).rowCount, `${role} ${table}`).toBe(
          0,
        );
      }
      await expect(
        as(
          role,
          "insert into app.organizations (name, slug, kind) values ('x', 'x', 'demo')",
          true,
        ),
      ).rejects.toThrow(/row-level security/);
      expect(await count(role, "memberships")).toBe(role === "anon" ? 0 : 1);
      expect(await count(role, "profiles")).toBe(role === "anon" ? 0 : 1);
      expect(await count(role, "locations")).toBe(3);
      expect(await count(role, "customers")).toBe(0);
    }
  });

  test("a row cannot tie a person to another organisation's branch", async () => {
    const { rows } = await db.query(
      `insert into app.organizations (name, slug, kind) values ('Other', 'other-org', 'demo') returning id`,
    );
    await expect(
      db.query(
        `insert into app.location_memberships (org_id, membership_id, location_id, role)
         values ($1, $2, $3, 'manager')`,
        [rows[0].id, members.host, paris],
      ),
    ).rejects.toThrow(/foreign key/);
    await db.query("delete from app.organizations where id = $1", [rows[0].id]);
  });
});
