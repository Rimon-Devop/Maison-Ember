import type { SupabaseClient } from "@supabase/supabase-js";
import { getActive } from "@/lib/words";
import type { Database } from "./database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

/** False in a build without a backend. Pages then say so instead of offering a form that fails. */
export const BACKEND_READY = url !== "" && key !== "";

export type Client = SupabaseClient<Database, "api">;
let client: Promise<Client> | undefined;

/** Loaded on first use, so public pages do not download the library. */
export function getClient(): Promise<Client> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient<Database, "api">(url, key, {
      db: { schema: "api" },
      auth: { storageKey: "maison-ember-session", detectSessionInUrl: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (String(input).startsWith(`${url}/rest/`)) {
            headers.set("x-correlation-id", crypto.randomUUID());
            headers.set("accept-language", getActive().language);
          }
          return fetch(input, { ...init, headers, signal: AbortSignal.timeout(10_000) });
        },
      },
    }),
  );
  return client;
}
