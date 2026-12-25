"use client";

import { useSyncExternalStore } from "react";

let opened: Date | null = null;
const subscribe = () => () => {};
const getNow = () => (opened ??= new Date());

/** The moment the page opened, or null in the pre-rendered HTML, which has no "today". */
export function useNow(): Date | null {
  return useSyncExternalStore(subscribe, getNow, () => null);
}
