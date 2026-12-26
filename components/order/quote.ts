"use client";

import { useLoad } from "@/components/shared/use-load";
import type { OrderLine } from "@/features/ordering/order";
import { quoteOrder } from "@/lib/api/orders";

/** Asks the server for prices whenever the list changes. An older reply never counts. */
export function useQuote(
  locationId: string,
  lines: readonly OrderLine[],
  attempt: number,
  ask = quoteOrder,
) {
  const key = `${locationId} ${attempt} ${JSON.stringify(lines)}`;
  const { data, error } = useLoad(key, async () => ({
    key,
    quote: lines.length > 0 ? await ask(locationId, lines) : null,
  }));
  return { quote: data?.key === key ? data.quote : null, error };
}
