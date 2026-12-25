"use client";

import { useSyncExternalStore } from "react";

const KEY = "maison-ember-city";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    // Storage can be switched off. The choice then lasts for one page.
    return null;
  }
};

/** The restaurant this visitor picked last. Kept in this tab only, and never sent anywhere. */
export function useChosenRestaurant(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

export function rememberRestaurant(slug: string): void {
  try {
    sessionStorage.setItem(KEY, slug);
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}
