"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Photo } from "@/components/shared/photo";
import { HOURS_TEXT, LOCATIONS, matchLocation, menuPath } from "@/features/demo/locations";

export function LocationDetail() {
  const location = matchLocation(useSearchParams().get("slug"));

  if (!location) {
    return (
      <div className="gutter-wide py-20 lg:py-28">
        <h1 className="type-title">Choose a restaurant</h1>
        <p className="mt-5 text-lg text-ash">This link does not match one of our restaurants.</p>
        <ul className="mt-8">
          {LOCATIONS.map((item) => (
            <li key={item.slug}>
              <Link
                href={`/location/?slug=${item.slug}`}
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

  const facts = [
    ["Open", `${HOURS_TEXT}. The last table starts at 20:30.`],
    ["Prices", location.currency === "GBP" ? "Pounds sterling" : "Euros"],
    ["Access", location.access],
    ["Address", "None. This restaurant is fictional."],
  ];

  return (
    <>
      <Photo id={location.photo} eager className="h-80 w-full md:h-[min(38rem,62svh)]" />
      <div className="grid border-t-2 border-brass lg:grid-cols-[7fr_5fr]">
        <div className="gutter py-12 lg:py-20 3xl:pl-[calc((100vw-105rem)/2)]">
          <h1 className="font-display text-6xl leading-none font-medium lg:text-8xl">
            {location.city}
          </h1>
          <p className="type-dish mt-3 text-ash">{location.name}</p>
          <p className="mt-8 max-w-[48ch] text-xl leading-relaxed">{location.intro}</p>
          <p className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            <Link href={`/reservations/?location=${location.slug}`} className="button-ember">
              Reserve in {location.city}
            </Link>
            <Link href={menuPath(location.slug)} className="link text-lg">
              See the {location.city} menu
            </Link>
          </p>
        </div>
        <div className="surface-paper gutter py-12 lg:py-20 lg:pl-14">
          <h2 className="type-heading">Before you visit</h2>
          <dl className="mt-6">
            {facts.map(([term, detail]) => (
              <div
                key={term}
                className="border-b border-crease py-4 sm:grid sm:grid-cols-[6rem_1fr]"
              >
                <dt className="font-semibold">{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-ink-soft">Sample details for a concept site.</p>
        </div>
      </div>
      <nav aria-label="Other restaurants" className="gutter-wide border-t border-seam py-10">
        <ul className="flex flex-wrap gap-x-10 gap-y-2">
          {LOCATIONS.filter((item) => item !== location).map((item) => (
            <li key={item.slug}>
              <Link
                href={`/location/?slug=${item.slug}`}
                className="inline-block py-2 font-display text-4xl font-medium hover:underline"
              >
                {item.city}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
