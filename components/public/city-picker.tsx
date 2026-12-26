"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage, Words } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { findLocation, HOURS_TEXT, LOCATIONS, locationPath } from "@/features/demo/locations";
import { rememberRestaurant, useChosenRestaurant } from "@/lib/chosen-restaurant";
import { t } from "@/lib/words";

export function CityPicker({ title }: { title: string }) {
  useLanguage();
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = useChosenRestaurant();
  const selected = findLocation(picked ?? chosen);

  return (
    <section
      id="locations"
      aria-labelledby="locations-title"
      className="grid border-t border-seam lg:grid-cols-[7fr_5fr]"
    >
      <div className="gutter py-16 lg:py-24 3xl:pl-[calc((100vw-105rem)/2)]">
        <h2 id="locations-title" className="text-lg text-ash">
          <Words>{title}</Words>
        </h2>
        <ul className="mt-6 lg:mt-8">
          {LOCATIONS.map((location) => (
            <li key={location.slug}>
              <button
                type="button"
                aria-pressed={location.slug === selected.slug}
                onClick={() => {
                  setPicked(location.slug);
                  rememberRestaurant(location.slug);
                }}
                className={`block py-1 text-left font-display text-6xl leading-[1.08] font-medium lg:text-8xl ${
                  location.slug === selected.slug ? "text-ivory" : "text-ash-dim hover:text-ash"
                }`}
              >
                {t(location.city)}
              </button>
            </li>
          ))}
        </ul>
        <div aria-live="polite" className="mt-8">
          <p>{t("{name}. Open {hours}.", { name: selected.name, hours: t(HOURS_TEXT) })}</p>
        </div>
        <p className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
          <Link href={`/reservations/?location=${selected.slug}`} className="link">
            {t("Reserve in {city}", { city: t(selected.city) })}
          </Link>
          <Link href={locationPath(selected.slug)} className="link">
            {t("About {name}", { name: selected.name })}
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
