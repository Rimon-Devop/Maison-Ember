"use client";

import { useEffect, useSyncExternalStore } from "react";
import * as z from "zod/mini";
import {
  BUILT_PAGES,
  type FieldKind,
  type FieldRule,
  type PageContent,
  type PageKey,
  PAGES,
} from "@/features/content/fields";
import { builtMenu, type Menu, MenuContent } from "@/features/menus/menu";
import { BACKEND_READY } from "./client";

/**
 * Published menus and page text. Pages show what the site was built with, then the current version.
 * Requests are plain, so guests do not download the account library.
 */
export type PublishedStatus = "built" | "checking" | "live" | "unavailable";
interface Entry<T> {
  status: PublishedStatus;
  value: T;
}

const VALUE: Record<FieldKind, z.ZodMiniType> = {
  line: z.string(),
  text: z.string(),
  photo: z.string(),
  photos: z.array(z.string()),
  points: z.array(z.string()),
  pairs: z.array(z.object({ title: z.string(), text: z.string() })),
};
/** Checks a page against its fields before any component uses it. */
export function parsePage<K extends PageKey>(key: K, content: unknown): PageContent<K> {
  const rules: Record<string, FieldRule> = PAGES[key].fields;
  const fields = Object.entries(rules).map(([name, { kind }]) => [name, VALUE[kind]]);
  return z.parse(z.object(Object.fromEntries(fields)), content) as PageContent<K>;
}

async function read(query: string): Promise<unknown[]> {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/public_documents?locale=eq.en&${query}`,
    {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" },
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (!response.ok) throw new Error(`Content request failed: ${response.status}`);
  return z.parse(z.array(z.unknown()), await response.json());
}

const MenuRow = z.object({
  currency: z.enum(["GBP", "EUR"]),
  content: MenuContent,
  sold_out: z.array(z.string()),
});
async function readMenu(slug: string): Promise<Menu | null> {
  const rows = await read(
    `select=currency,content,sold_out&kind=eq.menu&location_slug=eq.${encodeURIComponent(slug)}`,
  );
  if (rows.length === 0) return null;
  const { currency, content, sold_out } = z.parse(MenuRow, rows[0]);
  const soldOut = content.sections
    .flatMap((section) => section.items)
    .filter((item) => item.id && sold_out.includes(item.id))
    .map((item) => item.code);
  return { currency, sections: content.sections, soldOut };
}
async function readPage<K extends PageKey>(key: K): Promise<PageContent<K>> {
  const rows = await read(`select=content&kind=eq.page&key=eq.${key}`);
  if (rows.length === 0) return BUILT_PAGES[key];
  return parsePage(key, z.parse(z.object({ content: z.unknown() }), rows[0]).content);
}

/** One shared copy, so moving between pages does not flash back to the built text. */
const entries = new Map<string, Entry<unknown>>();
const loadedAt = new Map<string, number>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const FRESH_MS = 15_000;

function usePublished<T>(key: string, built: Entry<T>, load: () => Promise<T>): Entry<T> {
  const entry = useSyncExternalStore(
    subscribe,
    () => (entries.get(key) as Entry<T> | undefined) ?? built,
    () => built,
  );
  useEffect(() => {
    if (!BACKEND_READY || Date.now() - (loadedAt.get(key) ?? 0) < FRESH_MS) return;
    loadedAt.set(key, Date.now());
    const store = (value: Entry<T>) => {
      entries.set(key, value);
      for (const listener of listeners) listener();
    };
    load().then(
      (value) => store({ status: "live", value }),
      () => {
        loadedAt.delete(key);
        const last = entries.get(key) as Entry<T> | undefined;
        store({ status: "unavailable", value: last?.value ?? built.value });
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says what to load
  }, [key]);
  return entry;
}

const builtStatus: PublishedStatus = BACKEND_READY ? "checking" : "built";
const builtEntries = new Map<string, Entry<unknown>>();
function builtEntry<T>(key: string, value: () => T): Entry<T> {
  if (!builtEntries.has(key)) builtEntries.set(key, { status: builtStatus, value: value() });
  return builtEntries.get(key) as Entry<T>;
}

export function usePage<K extends PageKey>(key: K): PageContent<K> {
  const id = `page ${key}`;
  return usePublished(
    id,
    builtEntry(id, () => BUILT_PAGES[key]),
    () => readPage(key),
  ).value;
}

/** The value is null when the restaurant has no published menu. */
export function useMenu(slug: string): Entry<Menu | null> {
  const id = `menu ${slug}`;
  return usePublished(
    id,
    builtEntry(id, () => builtMenu(slug)),
    () => readMenu(slug),
  );
}

const PhotoRow = z.array(z.object({ alt: z.string(), file: z.string() }));
export interface UploadedPhoto {
  alt: string;
  source: string;
}
const photos = new Map<string, Promise<UploadedPhoto | null>>();
/** A photograph that staff uploaded. Guests only receive approved ones. */
export function loadPhoto(id: string): Promise<UploadedPhoto | null> {
  const known = photos.get(id);
  if (known) return known;
  const request = (async () => {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/get_photo`, {
      method: "POST",
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_photo_id: id }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`Photo request failed: ${response.status}`);
    const row = z.parse(PhotoRow, await response.json())[0];
    return row ? { alt: row.alt, source: `data:image/jpeg;base64,${row.file}` } : null;
  })();
  photos.set(id, request);
  request.catch(() => photos.delete(id));
  return request;
}
