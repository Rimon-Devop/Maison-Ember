import * as z from "zod/mini";
import { getClient, type Client } from "./client";
import { toApiError } from "./errors";

/** Sends one request and checks the reply before any page uses it. */
export async function call<T>(
  request: (client: Client) => PromiseLike<{ data: unknown; error: unknown }>,
  schema: z.ZodMiniType<T>,
): Promise<T> {
  try {
    const { data, error } = await request(await getClient());
    if (error) throw error;
    return schema.parse(data);
  } catch (cause) {
    throw toApiError(cause);
  }
}

/** For functions that return nothing. */
export const Nothing = z.nullish(z.unknown());
