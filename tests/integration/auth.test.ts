import { randomUUID } from "node:crypto";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  auth,
  claimsOf,
  MAIL_URL,
  makeToken,
  newEmail,
  newPerson,
  openDatabase,
  type Person,
  rest,
  rpc,
  signIn,
} from "./support";

let db: Client;
let person: Person;
beforeAll(async () => {
  db = await openDatabase();
  person = await newPerson("auth");
});
afterAll(() => db.end());

/** The newest captured message for an address. Nothing is ever delivered. */
async function mailTo(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const found = await (
      await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
    ).json();
    if (found.messages?.[0]) {
      const id = found.messages[0].ID;
      return (await (await fetch(`${MAIL_URL}/api/v1/message/${id}`)).json()).HTML;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("No message was captured");
}
const linkIn = (html: string) => {
  const url = new URL((/href="([^"]+)"/.exec(html)?.[1] ?? "").replaceAll("&amp;", "&"));
  const values = new URLSearchParams(url.hash.slice(1));
  return {
    address: url.origin + url.pathname,
    type: values.get("type"),
    hash: values.get("token_hash"),
  };
};

describe("tokens", () => {
  const session = () => ({ sub: person.id, session_id: claimsOf(person.token).session_id });

  test("a real session works, and a hand-made token with its claims proves the method", async () => {
    expect((await rpc("my_access", person.token)).status).toBe(200);
    expect((await rpc("my_access", makeToken(session()))).status).toBe(200);
  });

  test.each([
    ["signed with another key", () => makeToken(session(), { secret: "x".repeat(40) })],
    ["unsigned", () => makeToken(session(), { alg: "none" })],
    ["expired", () => makeToken({ ...session(), exp: Math.floor(Date.now() / 1000) - 120 })],
    ["meant for another service", () => makeToken({ ...session(), aud: "other" })],
    ["not a token", () => "abc.def.ghi"],
  ])("refuses a token that is %s", async (_, make) => {
    expect((await rpc("my_access", make())).status).toBe(401);
  });

  test("refuses an edited payload under the original signature", async () => {
    const [head, , signature] = person.token.split(".");
    const body = Buffer.from(
      JSON.stringify({ ...claimsOf(person.token), sub: randomUUID() }),
    ).toString("base64url");
    expect((await rpc("my_access", `${head}.${body}.${signature}`)).status).toBe(401);
  });

  test("refuses a signed token without a live session", async () => {
    for (const claims of [{ sub: person.id }, { sub: person.id, session_id: randomUUID() }]) {
      const reply = await rpc("my_access", makeToken(claims));
      expect([reply.status, reply.body.code]).toEqual([401, "sign_in_required"]);
      expect((await rest("my_profile", makeToken(claims))).body).toEqual([]);
    }
  });

  test("refuses another person's session ID", async () => {
    const other = await newPerson("other");
    const mixed = makeToken({ sub: other.id, session_id: claimsOf(person.token).session_id });
    expect((await rpc("my_access", mixed)).status).toBe(401);
  });

  test("anonymous callers cannot use signed-in functions", async () => {
    expect((await rpc("my_access", null)).status).toBe(401);
    expect((await rest("my_profile", null)).status).toBe(401);
  });
});

describe("sessions", () => {
  test("signing out stops the old access token at once", async () => {
    const leaving = await newPerson("leaving");
    expect((await rpc("my_access", leaving.token)).status).toBe(200);
    expect((await auth("logout", {}, { token: leaving.token })).status).toBe(204);
    expect((await rpc("my_access", leaving.token)).status).toBe(401);
    expect(
      (await auth("token?grant_type=refresh_token", { refresh_token: leaving.refresh })).status,
    ).toBe(400);
  });

  test("a banned account loses access at once", async () => {
    const banned = await newPerson("banned");
    await auth(`admin/users/${banned.id}`, { ban_duration: "24h" }, { admin: true, method: "PUT" });
    expect((await rpc("my_access", banned.token)).status).toBe(401);
  });

  test("claims a person writes about themselves give no rights", async () => {
    const email = newEmail("liar");
    const password = randomUUID();
    const data = { role: "owner", org_id: randomUUID(), is_owner: true, display_name: "Owner" };
    await auth("admin/users", { email, password, email_confirm: true }, { admin: true });
    const { access_token: token } = (await signIn(email, password)).body;
    expect((await auth("user", { data }, { token, method: "PUT" })).status).toBe(200);
    const again = (await signIn(email, password)).body.access_token;
    expect((await rpc("my_access", again)).body).toEqual([]);
    expect((await rest("my_profile", again)).body[0].display_name).toBeNull();
  });
});

describe("account emails", () => {
  const callback = "http://127.0.0.1:4173/Maison-Ember/auth/callback/";
  const signUp = (email: string, password: string, to = callback) =>
    auth(`signup?redirect_to=${encodeURIComponent(to)}`, { email, password });

  test("an account opens only after its email is confirmed, and the link works once", async () => {
    const email = newEmail("confirm");
    const password = randomUUID();
    expect((await signUp(email, password)).body.access_token).toBeUndefined();
    expect((await signIn(email, password)).body.error_code).toBe("email_not_confirmed");
    const link = linkIn(await mailTo(email));
    expect([link.address, link.type]).toEqual([callback, "signup"]);
    const confirm = () => auth("verify", { type: "signup", token_hash: link.hash });
    const first = await confirm();
    expect(first.status).toBe(200);
    expect((await rpc("open_guest_account", first.body.access_token)).status).toBe(200);
    expect((await confirm()).status).toBe(403);
  });

  test("a redirect to another site is replaced by our own page", async () => {
    for (const target of [
      "https://evil.example/",
      "http://127.0.0.1:4173.evil.example/auth/callback/",
      "//evil.example/auth/callback/",
      "javascript:alert(1)",
    ]) {
      const email = newEmail("redirect");
      await signUp(email, randomUUID(), target);
      expect(linkIn(await mailTo(email)).address).toBe("http://127.0.0.1:4173/auth/callback/");
    }
  });

  test("a password reset replaces the password and ends other sessions", async () => {
    const owner = await newPerson("reset");
    const reply = await auth(`recover?redirect_to=${encodeURIComponent(callback)}`, {
      email: owner.email,
    });
    expect(reply.status).toBe(200);
    const link = linkIn(await mailTo(owner.email));
    expect(link.type).toBe("recovery");
    const recovered = await auth("verify", { type: "recovery", token_hash: link.hash });
    const token = recovered.body.access_token;
    const password = randomUUID();
    expect((await auth("user", { password }, { token, method: "PUT" })).status).toBe(200);
    expect((await signIn(owner.email, owner.password)).status).toBe(400);
    expect((await signIn(owner.email, password)).status).toBe(200);
    expect((await rpc("my_access", owner.token)).status).toBe(401);
  });

  test("replies do not reveal whether an address has an account", async () => {
    const known = await auth("recover", { email: person.email });
    const unknown = await auth("recover", { email: newEmail("nobody") });
    expect([known.status, known.body]).toEqual([unknown.status, unknown.body]);
    const wrong = await signIn(person.email, "wrong-password-1");
    const missing = await signIn(newEmail("nobody"), "wrong-password-1");
    expect([wrong.status, wrong.body.msg]).toEqual([missing.status, missing.body.msg]);
  });

  test("short passwords are refused", async () => {
    expect((await signUp(newEmail("weak"), "short-pw-11")).body.error_code).toBe("weak_password");
  });
});

describe("guest accounts", () => {
  test("each person sees only their own profile and cannot change it directly", async () => {
    const [one, two] = [await newPerson("one"), await newPerson("two")];
    expect((await rpc("update_my_profile", one.token, { p_display_name: " Ada " })).status).toBe(
      204,
    );
    expect((await rest("my_profile", one.token)).body).toMatchObject([
      { user_id: one.id, display_name: "Ada" },
    ]);
    const seen = await rest(`my_profile?user_id=eq.${one.id}`, two.token);
    expect([seen.status, seen.body]).toEqual([200, []]);
    for (const method of ["PATCH", "DELETE"]) {
      const body = method === "PATCH" ? { display_name: "x" } : undefined;
      expect(
        (await rest(`my_profile?user_id=eq.${one.id}`, two.token, { method, body })).status,
      ).toBe(403);
    }
  });

  test("a bad name gets a field message and a correlation ID", async () => {
    const id = randomUUID();
    for (const name of ["", "   ", "x".repeat(81), "a\u0007b"]) {
      const reply = await rpc(
        "update_my_profile",
        person.token,
        { p_display_name: name },
        { "x-correlation-id": id },
      );
      expect(reply.status).toBe(400);
      expect(reply.body.code).toBe("invalid");
      expect(JSON.parse(reply.body.details)).toEqual({
        correlationId: id,
        fieldErrors: { displayName: "Enter a name of up to 80 characters." },
      });
    }
  });

  test("unknown parameters are refused", async () => {
    const reply = await rpc("update_my_profile", person.token, {
      p_display_name: "Ada",
      role: "owner",
    });
    expect(reply.status).toBe(404);
  });

  test("opening an account twice keeps one record", async () => {
    const first = await rpc("open_guest_account", person.token);
    expect(await rpc("open_guest_account", person.token)).toMatchObject({ body: first.body });
    const { rowCount } = await db.query("select 1 from app.customers where user_id = $1", [
      person.id,
    ]);
    expect(rowCount).toBe(1);
  });

  test("too many changes get 429 with a wait time", async () => {
    const busy = await newPerson("busy");
    const replies = await Promise.all(
      Array.from({ length: 25 }, () =>
        rpc("update_my_profile", busy.token, { p_display_name: "Busy" }),
      ),
    );
    const refused = replies.filter((reply) => reply.status === 429);
    expect(replies.filter((reply) => reply.status === 204)).toHaveLength(20);
    expect(refused).toHaveLength(5);
    expect(refused[0]?.headers.get("retry-after")).toBe("600");
    expect(refused[0]?.body.code).toBe("rate_limited");
  });
});
