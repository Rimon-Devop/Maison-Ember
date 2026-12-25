"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LocationDetail } from "@/components/public/location-detail";
import { LOCATIONS, locationPath, matchLocation } from "@/features/demo/locations";

/** Handles /location/?slug=, the form branches added later will use. */
export function LocationFromQuery() {
  const location = matchLocation(useSearchParams().get("slug"));
  if (location) return <LocationDetail location={location} />;
  return (
    <div className="gutter-wide py-20 lg:py-28">
      <h1 className="type-title">Choose a restaurant</h1>
      <p className="mt-5 text-lg text-ash">This link does not match one of our restaurants.</p>
      <ul className="mt-8">
        {LOCATIONS.map((item) => (
          <li key={item.slug}>
            <Link
              href={locationPath(item.slug)}
              className="inline-block py-2 font-display text-5xl font-medium hover:underline"
            >
              {item.city}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
