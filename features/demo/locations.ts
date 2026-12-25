import type { PhotoId } from "@/lib/assets";

/** Fictional branches from docs/01. Opening details are sample data. */
export interface DemoLocation {
  slug: string;
  city: string;
  name: string;
  timeZone: string;
  photo: PhotoId;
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
    photo: "A01",
    closedDays: CLOSED_MON_TUE,
  },
  {
    slug: "paris",
    city: "Paris",
    name: "Atelier Ember",
    timeZone: "Europe/Paris",
    photo: "A15",
    closedDays: CLOSED_MON_TUE,
  },
  {
    slug: "amsterdam",
    city: "Amsterdam",
    name: "Canal Ember",
    timeZone: "Europe/Amsterdam",
    photo: "A16",
    closedDays: CLOSED_MON_TUE,
  },
] as const satisfies readonly DemoLocation[];

export function findLocation(slug: string | null): DemoLocation {
  return LOCATIONS.find((location) => location.slug === slug) ?? LOCATIONS[0];
}
