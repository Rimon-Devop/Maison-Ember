import {
  LOCATIONS,
  matchLocation,
  menuPath,
  qrCardPath,
  type DemoLocation,
} from "@/features/demo/locations";
import type { PhotoId } from "@/lib/assets";
import type { Currency } from "@/lib/money";
import type { Service } from "./hours";

/** What guests see about one restaurant, from the build or from the server. */
export interface PublicLocation {
  /** Known only once the server has answered. */
  id?: string;
  slug: string;
  city: string;
  name: string;
  currency: Currency;
  intro: string;
  access: string;
  hours: readonly Service[];
  seatingMinutes: number;
  timeZone: string;
  maxParty: number;
  windowDays: number;
  takesBookings: boolean;
  takesOrders: boolean;
  /** For each guest, in pence or cents. Zero means that no deposit is asked for. */
  deposit: number;
  /** The smallest group that leaves a deposit. */
  depositFrom: number;
  /** Restaurants added later have no approved photograph yet. */
  photo?: PhotoId;
  /** True when this build holds a page for it. */
  builtIn: boolean;
}

/** Dinner from 17:30 to 22:30 on every open day, matching supabase/seed.sql. */
const dinners = (closedDays: readonly number[]): Service[] =>
  [0, 1, 2, 3, 4, 5, 6]
    .filter((day) => !closedDays.includes(day))
    .map((day) => ({ day, start: 1050, end: 1350 }));

const fromBuild = (item: DemoLocation): PublicLocation => ({
  slug: item.slug,
  city: item.city,
  name: item.name,
  currency: item.currency,
  intro: item.intro,
  access: item.access,
  hours: dinners(item.closedDays),
  seatingMinutes: 120,
  timeZone: item.timeZone,
  maxParty: 6,
  windowDays: 45,
  takesBookings: true,
  takesOrders: true,
  // Known only from the server, and nothing can be booked without it.
  deposit: 0,
  depositFrom: 1,
  photo: item.photo,
  builtIn: true,
});

/** The details known when the site was built. */
export const BUILT_LOCATIONS: readonly PublicLocation[] = LOCATIONS.map(fromBuild);

/** Restaurants added after the build have no page of their own, so they share one with ?slug=. */
export const menuAddress = (slug: string) =>
  matchLocation(slug) ? menuPath(slug) : `/menu/restaurant/?slug=${encodeURIComponent(slug)}`;
export const qrCardAddress = (slug: string) =>
  matchLocation(slug) ? qrCardPath(slug) : `/qr-menu/restaurant/?slug=${encodeURIComponent(slug)}`;
