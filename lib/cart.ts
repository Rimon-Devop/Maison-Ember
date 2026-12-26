"use client";

import { useSyncExternalStore } from "react";
import * as z from "zod/mini";
import type { OrderLine } from "@/features/ordering/order";

/**
 * One list of dishes for each restaurant or table, so orders never mix. It stays in this tab, and
 * the server is asked only for prices until the guest places the order.
 */
const KEY = "maison-ember-order";
const Lines = z.array(
  z.object({
    key: z.string(),
    itemId: z.string(),
    options: z.array(z.string()),
    quantity: z.int(),
    note: z.string(),
  }),
);
const Carts = z.record(z.string(), Lines);
type Carts = Record<string, OrderLine[]>;

const NONE: OrderLine[] = [];
let carts: Carts | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function read(): Carts {
  if (carts) return carts;
  try {
    carts = z.parse(Carts, JSON.parse(sessionStorage.getItem(KEY) ?? "{}"));
  } catch {
    carts = {};
  }
  return carts;
}

export function setCart(id: string, change: (lines: OrderLine[]) => OrderLine[]): void {
  const current = read();
  carts = { ...current, [id]: change(current[id] ?? NONE) };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(carts));
  } catch {
    // Without storage the list lasts until the page closes.
  }
  for (const listener of listeners) listener();
}

export const useCart = (id: string): OrderLine[] =>
  useSyncExternalStore(
    subscribe,
    () => read()[id] ?? NONE,
    () => NONE,
  );
