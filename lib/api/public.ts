"use client";

import { useEffect, useState } from "react";
import * as z from "zod/mini";
import { BUILT_LOCATIONS, type PublicLocation } from "@/features/locations/public";
import { BACKEND_READY } from "./client";
import { Hours } from "./locations";

const Row = z.object({
  location_id: z.uuid(),
  slug: z.string(),
  city: z.string(),
  name: z.string(),
  currency: z.enum(["GBP", "EUR"]),
  intro: z.string(),
  access_note: z.string(),
  seating_minutes: z.int(),
  time_zone: z.string(),
  max_party: z.int(),
  booking_window_days: z.int(),
  takes_bookings: z.boolean(),
  takes_orders: z.boolean(),
  deposit_minor: z.int(),
  deposit_from: z.int(),
  hours: Hours,
});

/** A plain request, so guests do not download the account library. */
async function fetchLocations(): Promise<PublicLocation[]> {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/public_locations?select=${Object.keys(Row.shape).join(",")}`,
    {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" },
      signal: AbortSignal.timeout(8_000),
    },
  );
  if (!response.ok) throw new Error(`Locations request failed: ${response.status}`);
  const rows = z.parse(z.array(Row), await response.json());
  // Keep the built order, then add newer restaurants by city, so the page does not jump.
  const place = (slug: string) => {
    const index = BUILT_LOCATIONS.findIndex((item) => item.slug === slug);
    return index < 0 ? BUILT_LOCATIONS.length : index;
  };
  rows.sort((a, b) => place(a.slug) - place(b.slug) || a.city.localeCompare(b.city));
  return rows.map((row) => {
    const built = BUILT_LOCATIONS.find((item) => item.slug === row.slug);
    return {
      id: row.location_id,
      slug: row.slug,
      city: row.city,
      name: row.name,
      currency: row.currency,
      intro: row.intro,
      access: row.access_note,
      hours: row.hours,
      seatingMinutes: row.seating_minutes,
      timeZone: row.time_zone,
      maxParty: row.max_party,
      windowDays: row.booking_window_days,
      takesBookings: row.takes_bookings,
      takesOrders: row.takes_orders,
      deposit: row.deposit_minor,
      depositFrom: row.deposit_from,
      photo: built?.photo,
      builtIn: built !== undefined,
    };
  });
}

/** built: no backend in this copy. checking and unavailable also show the built details. */
export interface PublicLocations {
  status: "built" | "checking" | "live" | "unavailable";
  locations: readonly PublicLocation[];
}

export function usePublicLocations(): PublicLocations {
  const [state, setState] = useState<PublicLocations>({
    status: BACKEND_READY ? "checking" : "built",
    locations: BUILT_LOCATIONS,
  });
  useEffect(() => {
    if (!BACKEND_READY) return;
    let current = true;
    fetchLocations().then(
      (locations) => current && setState({ status: "live", locations }),
      () => current && setState({ status: "unavailable", locations: BUILT_LOCATIONS }),
    );
    return () => {
      current = false;
    };
  }, []);
  return state;
}
