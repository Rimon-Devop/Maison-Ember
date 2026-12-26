import type { Metadata } from "next";

/** The public address, such as https://example.com. Without one, no page asks to be found. */
export const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_ORIGIN ?? "";
if (SITE_ORIGIN && !/^https:\/\/[a-z0-9.-]+$/.test(SITE_ORIGIN)) {
  throw new Error("NEXT_PUBLIC_SITE_ORIGIN must be empty or look like https://example.com");
}
export const publicAddress = (path: string) =>
  `${SITE_ORIGIN}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;

/** For pages anyone may find. Every other page keeps the "noindex" of the root layout. */
export function findable(path: string, metadata: Metadata): Metadata {
  if (!SITE_ORIGIN) return metadata;
  return {
    ...metadata,
    robots: { index: true, follow: true },
    alternates: { canonical: publicAddress(path) },
  };
}
