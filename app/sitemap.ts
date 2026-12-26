import type { MetadataRoute } from "next";
import { LOCATIONS } from "@/features/demo/locations";
import { publicAddress, SITE_ORIGIN } from "@/lib/seo";

export const dynamic = "force-static";

/** The pages with a canonical address. Empty until the site is built for a public address. */
export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE_ORIGIN) return [];
  const places = LOCATIONS.map(({ slug }) => slug);
  return [
    "/",
    "/menu/",
    ...places.filter((slug) => slug !== "london").map((slug) => `/menu/${slug}/`),
    "/experience/",
    "/gallery/",
    "/locations/",
    ...places.map((slug) => `/location/${slug}/`),
    "/private-dining/",
    "/reservations/",
    "/order/",
    "/demo/",
    "/contact/",
    "/policies/",
  ].map((path) => ({ url: publicAddress(path) }));
}
