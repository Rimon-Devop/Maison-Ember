import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { Client } from "pg";

/** Connection details of the disposable local stack. Never point these tests at a hosted project. */
const status = JSON.parse(
  execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
) as Record<string, string>;

function setting(name: string): string {
  const value = status[name];
  if (!value) throw new Error(`Local stack is not running: ${name} is missing`);
  return value;
}

export const API_URL = setting("API_URL");
export const PUBLISHABLE_KEY = setting("PUBLISHABLE_KEY");
export const MAIL_URL = setting("MAILPIT_URL");
const SECRET_KEY = setting("SECRET_KEY");
const JWT_SECRET = setting("JWT_SECRET");
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API_URL)) {
  throw new Error("Integration tests run only against a local stack");
}

export async function openDatabase(): Promise<Client> {
  const client = new Client({ connectionString: setting("DB_URL") });
  await client.connect();
  return client;
}

export interface Reply {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw replies are asserted, not used
  body: any;
  headers: Headers;
}

async function send(url: string, init: RequestInit): Promise<Reply> {
  const response = await fetch(url, init);
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // Keep the text.
  }
  return { status: response.status, body, headers: response.headers };
}

/** Calls a database function the way a browser does. */
export function rpc(
  name: string,
  token: string | null,
  args: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<Reply> {
  return send(`${API_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE_KEY,
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(args),
  });
}

export function rest(
  path: string,
  token: string | null,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<Reply> {
  return send(`${API_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: PUBLISHABLE_KEY,
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

export function auth(
  path: string,
  body: unknown,
  options: { token?: string; admin?: boolean; method?: string } = {},
): Promise<Reply> {
  const key = options.admin ? SECRET_KEY : PUBLISHABLE_KEY;
  return send(`${API_URL}/auth/v1/${path}`, {
    method: options.method ?? "POST",
    headers: {
      apikey: key,
      "content-type": "application/json",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export interface Person {
  id: string;
  email: string;
  password: string;
  token: string;
  refresh: string;
}

export const newEmail = (label: string) => `${label}-${randomUUID()}@example.invalid`;

export async function signIn(email: string, password: string): Promise<Reply> {
  return auth("token?grant_type=password", { email, password });
}

/** A confirmed account with a random password, signed in through the real Auth service. */
export async function newPerson(label: string): Promise<Person> {
  const email = newEmail(label);
  const password = randomUUID();
  const created = await auth(
    "admin/users",
    { email, password, email_confirm: true },
    { admin: true },
  );
  if (created.status !== 200) throw new Error(`Could not create a user: ${created.status}`);
  const session = await signIn(email, password);
  if (session.status !== 200) throw new Error(`Could not sign in: ${session.status}`);
  return {
    id: created.body.id,
    email,
    password,
    token: session.body.access_token,
    refresh: session.body.refresh_token,
  };
}

export async function newVisitor(): Promise<{ id: string; token: string }> {
  const reply = await auth("signup", {});
  if (reply.status !== 200) throw new Error(`Anonymous sign-in failed: ${reply.status}`);
  return { id: reply.body.user.id, token: reply.body.access_token };
}

/** Each demo visitor in a test comes from its own address, so the start limit stays separate. */
export const fromAddress = (address: string) => ({ "cf-connecting-ip": address });
let lastAddress = 0;
export const newAddress = () => `192.0.2.${(lastAddress += 1)}-${randomUUID()}`;

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Signs a token by hand, to try forged and expired ones. */
export function makeToken(
  claims: Record<string, unknown>,
  options: { secret?: string; alg?: "HS256" | "none" } = {},
): string {
  const alg = options.alg ?? "HS256";
  const now = Math.floor(Date.now() / 1000);
  const content = `${part({ alg, typ: "JWT" })}.${part({
    aud: "authenticated",
    role: "authenticated",
    iss: `${API_URL}/auth/v1`,
    iat: now,
    exp: now + 600,
    ...claims,
  })}`;
  if (alg === "none") return `${content}.`;
  const key = options.secret ?? JWT_SECRET;
  return `${content}.${createHmac("sha256", key).update(content).digest("base64url")}`;
}

export const claimsOf = (token: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());

export async function locationId(db: Client, slug: string, orgId?: string): Promise<string> {
  const { rows } = await db.query(
    `select l.id from app.locations l join app.organizations o on o.id = l.org_id
     where l.slug = $1 and (o.id = $2 or ($2 is null and o.kind = 'portfolio'))`,
    [slug, orgId ?? null],
  );
  return rows[0].id;
}

/** The six digits an authenticator app would show now. */
export function totp(secret: string): string {
  const bits = [...secret.replace(/=+$/, "")]
    .map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export async function enrol(token: string): Promise<{ id: string; secret: string }> {
  const reply = await auth("factors", { factor_type: "totp" }, { token });
  if (reply.status !== 200) throw new Error(`Could not enrol: ${reply.status}`);
  return { id: reply.body.id, secret: reply.body.totp.secret };
}

export async function verifyCode(token: string, factorId: string, code: string): Promise<Reply> {
  const challenge = await auth(`factors/${factorId}/challenge`, {}, { token });
  return auth(`factors/${factorId}/verify`, { challenge_id: challenge.body.id, code }, { token });
}

/** Completes the second sign-in step, as an owner or manager has to. */
export async function passSecondStep(person: Person): Promise<{ id: string; secret: string }> {
  const factor = await enrol(person.token);
  const reply = await verifyCode(person.token, factor.id, totp(factor.secret));
  if (reply.status !== 200) throw new Error(`Second step failed: ${reply.status}`);
  person.token = reply.body.access_token;
  person.refresh = reply.body.refresh_token;
  return factor;
}

/** Adds a person to the public restaurant's staff. Only the database owner can do this. */
export async function hire(
  db: Client,
  person: Person,
  role: string,
  slug: string,
  canRefund = false,
  secondStep = role === "owner" || role === "manager",
): Promise<string> {
  if (secondStep) await passSecondStep(person);
  const { rows } = await db.query(
    `insert into app.memberships (org_id, user_id, display_name, is_owner)
     select id, $1, $2, $3 from app.organizations where kind = 'portfolio' returning id, org_id`,
    [person.id, `Test ${role}`, role === "owner"],
  );
  if (role !== "owner") {
    await db.query(
      `insert into app.location_memberships (org_id, membership_id, location_id, role, can_refund)
       values ($1, $2, $3, $4, $5)`,
      [rows[0].org_id, rows[0].id, await locationId(db, slug), role, canRefund],
    );
  }
  return rows[0].id;
}
