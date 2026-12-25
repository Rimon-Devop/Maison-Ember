import type { Metadata } from "next";
import Link from "next/link";
import { Photo } from "@/components/shared/photo";
import { HOURS_TEXT, LOCATIONS, menuPath, locationPath } from "@/features/demo/locations";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Locations",
  description: "Maison Ember in London, Paris and Amsterdam: three fictional restaurants.",
};

export default function LocationsPage() {
  return (
    <SiteShell>
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">Three cities, one hearth</h1>
        <p className="mt-4 max-w-[60ch] text-lg text-ash">
          Each restaurant has its own room, menu prices and calendar. All three open {HOURS_TEXT},
          local time.
        </p>
      </div>
      <ul>
        {LOCATIONS.map((location, index) => (
          <li
            key={location.slug}
            className="grid border-t-2 border-brass lg:grid-cols-[7fr_5fr] lg:even:grid-cols-[5fr_7fr]"
          >
            <Photo
              id={location.photo}
              sizes="(min-width: 1024px) 58vw, 100vw"
              eager={index === 0}
              className={`h-64 w-full sm:h-88 lg:h-120 ${index % 2 ? "lg:order-2" : ""}`}
            />
            <div
              className={`gutter self-end py-10 lg:py-14 ${index % 2 ? "3xl:pl-[calc((100vw-105rem)/2)]" : "lg:pl-14"}`}
            >
              <h2 className="font-display text-6xl leading-none font-medium lg:text-7xl">
                {location.city}
              </h2>
              <p className="type-dish mt-2 text-ash">{location.name}</p>
              <p className="mt-5 max-w-[46ch] text-lg">{location.intro}</p>
              <p className="mt-6 flex flex-wrap gap-x-7 gap-y-3">
                <Link href={locationPath(location.slug)} className="link">
                  About {location.name}
                </Link>
                <Link href={menuPath(location.slug)} className="link">
                  {location.city} menu
                </Link>
                <Link href={`/reservations/?location=${location.slug}`} className="link">
                  Reserve in {location.city}
                </Link>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </SiteShell>
  );
}
