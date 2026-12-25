"use client";

import Link from "next/link";
import { useState } from "react";
import { Photo } from "@/components/shared/photo";
import { HOURS_TEXT, LOCATIONS, locationPath } from "@/features/demo/locations";

export function CityPicker() {
  const [index, setIndex] = useState(0);
  const selected = LOCATIONS[index] ?? LOCATIONS[0];

  return (
    <section
      id="locations"
      aria-labelledby="locations-title"
      className="grid border-t border-seam lg:grid-cols-[7fr_5fr]"
    >
      <div className="gutter py-16 lg:py-24 3xl:pl-[calc((100vw-105rem)/2)]">
        <h2 id="locations-title" className="text-lg text-ash">
          Three restaurants, each with its own room, menu and hours
        </h2>
        <ul className="mt-6 lg:mt-8">
          {LOCATIONS.map((location, i) => (
            <li key={location.slug}>
              <button
                type="button"
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={`block py-1 text-left font-display text-6xl leading-[1.08] font-medium lg:text-8xl ${
                  i === index ? "text-ivory" : "text-ash-dim hover:text-ash"
                }`}
              >
                {location.city}
              </button>
            </li>
          ))}
        </ul>
        <div aria-live="polite" className="mt-8">
          <p>
            {selected.name}. Open {HOURS_TEXT}.
          </p>
        </div>
        <p className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
          <Link href={`/reservations/?location=${selected.slug}`} className="link">
            Reserve in {selected.city}
          </Link>
          <Link href={locationPath(selected.slug)} className="link">
            About {selected.name}
          </Link>
        </p>
      </div>
      <Photo
        id={selected.photo}
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="h-72 w-full lg:h-full lg:min-h-130"
      />
    </section>
  );
}
