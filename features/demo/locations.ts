import type { PhotoId } from "@/lib/assets";
import type { Currency } from "@/lib/money";
import { msg } from "@/lib/words";

/** Fictional branches from docs/01. Opening details are sample data. */
export interface DemoLocation {
  slug: string;
  city: string;
  name: string;
  timeZone: string;
  currency: Currency;
  photo: PhotoId;
  intro: string;
  access: string;
  /** 0 = Sunday */
  closedDays: readonly number[];
}

const CLOSED_MON_TUE = [1, 2] as const;

export const LOCATIONS = [
  {
    slug: "london",
    city: "London",
    name: "Ember House",
    timeZone: "Europe/London",
    currency: "GBP",
    photo: "A01",
    intro:
      "Forty-four seats in dark oak and charcoal plaster, with the open hearth in view. A private room next door seats ten.",
    access: "Step-free from the entrance to the dining room. The private room has one step.",
    closedDays: CLOSED_MON_TUE,
  },
  {
    slug: "paris",
    city: "Paris",
    name: "Atelier Ember",
    timeZone: "Europe/Paris",
    currency: "EUR",
    photo: "A15",
    intro:
      "A high-ceilinged room of old plaster, pale stone and oak tables. The quietest of the three kitchens.",
    access: "Two steps at the entrance. Staff can place a ramp if you ask when booking.",
    closedDays: CLOSED_MON_TUE,
  },
  {
    slug: "amsterdam",
    city: "Amsterdam",
    name: "Canal Ember",
    timeZone: "Europe/Amsterdam",
    currency: "EUR",
    photo: "A16",
    intro:
      "A small room of bare brick and oak beams, with tall windows for the last of the daylight.",
    access: "Step-free dining room. The toilets are up a flight of stairs.",
    closedDays: CLOSED_MON_TUE,
  },
] as const satisfies readonly DemoLocation[];

export const HOURS_TEXT = msg("Wednesday to Sunday, 17:30 to 22:30");

export function matchLocation(slug: string | null): DemoLocation | undefined {
  return LOCATIONS.find((location) => location.slug === slug);
}

export function findLocation(slug: string | null): DemoLocation {
  return matchLocation(slug) ?? LOCATIONS[0];
}

export function menuPath(slug: string): string {
  return slug === LOCATIONS[0].slug ? "/menu/" : `/menu/${slug}/`;
}

export function locationPath(slug: string): string {
  return `/location/${slug}/`;
}

export function qrCardPath(slug: string): string {
  return slug === LOCATIONS[0].slug ? "/qr-menu/" : `/qr-menu/${slug}/`;
}
