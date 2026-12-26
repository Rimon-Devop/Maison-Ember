import type * as z from "zod/mini";
import { getActive } from "@/lib/words";
import { call } from "./call";
import { toApiError } from "./errors";

/** The person signed in to this browser, read without loading the account library. */
export function storedSession(): { isDemo: boolean } | null {
  try {
    const text = localStorage.getItem("maison-ember-session");
    if (!text) return null;
    const user = (JSON.parse(text) as { user?: { is_anonymous?: boolean } }).user;
    return user ? { isDemo: user.is_anonymous === true } : null;
  } catch {
    return null;
  }
}

/**
 * A plain request, so guests do not download the account library. Someone who is signed in goes
 * through it, so the server can attach the visit to their account or open their demo.
 */
export async function guest<T>(
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodMiniType<T>,
): Promise<T> {
  if (storedSession()) {
    // The generated types name one function at a time, and this helper serves them all.
    return call((client) => client.rpc(name as "find_times", args as never), schema);
  }
  try {
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: key,
        "content-type": "application/json",
        "x-correlation-id": crypto.randomUUID(),
        // The language of the messages about this visit.
        "accept-language": getActive().language,
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    const body: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) throw body;
    return schema.parse(body);
  } catch (cause) {
    throw toApiError(cause);
  }
}
