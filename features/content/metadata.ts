import type { Metadata } from "next";
import { findable } from "@/lib/seo";
import { BUILT_PAGES, type PageKey } from "./fields";

/** Search titles are part of the built page, so they change only when the site is built again. */
export function pageMetadata(key: Exclude<PageKey, "site">): Metadata {
  const { seoTitle, seoDescription } = BUILT_PAGES[key];
  return findable(key === "home" ? "/" : `/${key}/`, {
    // The home page shows its title as it is. Others get the restaurant's name added.
    title: key === "home" ? { absolute: seoTitle } : seoTitle,
    description: seoDescription,
  });
}
