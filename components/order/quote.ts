"use client";

import { useLoad } from "@/components/shared/use-load";
import type { OrderLine } from "@/features/ordering/order";
import type { Quote } from "@/lib/api/orders";

/** Asks the server for prices whenever the list or anything in `about` changes. Older replies never count. */
export function useQuote(
  about: readonly unknown[],
  lines: readonly OrderLine[],
  ask: () => Promise<Quote>,
) {
  const key = JSON.stringify([about, lines]);
  const { data, error } = useLoad(key, async () => ({
    key,
    quote: lines.length > 0 ? await ask() : null,
  }));
  return { quote: data?.key === key ? data.quote : null, error };
}
