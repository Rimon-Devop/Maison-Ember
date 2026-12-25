"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Photo } from "@/components/shared/photo";
import { locationPath, menuPath } from "@/features/demo/locations";
import { describeHours, toClock } from "@/features/locations/hours";
import { menuAddress, type PublicLocation } from "@/features/locations/public";
import { usePublicLocations, type PublicLocations } from "@/lib/api/public";

export function publicPath({ slug, builtIn }: PublicLocation): string {
  return builtIn ? locationPath(slug) : `/location/?slug=${slug}`;
}

/** Only shown when a connected site could not reach its server. */
export function StaleNote({ status }: { status: PublicLocations["status"] }) {
  return (
    <div role="status">
      {status === "unavailable" && (
        <p className="gutter-wide border-b border-seam py-4 text-lg">
          We could not load the latest details. These are the ones from when the site was last
          built.
        </p>
      )}
    </div>
  );
}

/** /location/?slug=, the form that restaurants added after the build use. */
export function LocationFromQuery() {
  return <LocationView slug={useSearchParams().get("slug") ?? ""} />;
}

export function LocationView({ slug }: { slug: string }) {
  const { status, locations } = usePublicLocations();
  const location = locations.find((item) => item.slug === slug);
  if (location) {
    return (
      <>
        <StaleNote status={status} />
        <LocationDetail location={location} others={locations.filter((x) => x !== location)} />
      </>
    );
  }
  return (
    <div className="gutter-wide min-h-[60svh] py-20 lg:py-28">
      <h1 className="type-title">
        {status === "checking" ? "Finding this restaurant" : "Choose a restaurant"}
      </h1>
      <p role="status" className="mt-5 text-lg text-ash">
        {status === "checking" && "One moment."}
        {status === "unavailable" &&
          "We could not check this link just now. Try again later, or choose one of these."}
        {(status === "live" || status === "built") &&
          "This link does not match a restaurant that is open to guests."}
      </p>
      {status !== "checking" && <Cities locations={locations} className="mt-8 text-5xl" />}
    </div>
  );
}

function Cities({
  locations,
  className,
}: {
  locations: readonly PublicLocation[];
  className: string;
}) {
  return (
    <ul className={`flex flex-wrap gap-x-10 gap-y-2 ${className}`}>
      {locations.map((item) => (
        <li key={item.slug}>
          <Link
            href={publicPath(item)}
            className="inline-block py-2 font-display font-medium hover:underline"
          >
            {item.city}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The latest start, when it is the same on every day with a service. */
function lastTable(location: PublicLocation): string | null {
  const ends = new Map<number, number>();
  for (const { day, end } of location.hours) ends.set(day, Math.max(end, ends.get(day) ?? 0));
  const [end, ...others] = new Set(ends.values());
  return end === undefined || others.length > 0 ? null : toClock(end - location.seatingMinutes);
}

function LocationDetail({
  location,
  others,
}: {
  location: PublicLocation;
  others: readonly PublicLocation[];
}) {
  const last = lastTable(location);
  const facts = [
    [
      "Open",
      [...describeHours(location.hours), ...(last ? [`The last table starts at ${last}`] : [])]
        .map((line) => `${line}.`)
        .join(" "),
    ],
    ["Prices", location.currency === "GBP" ? "Pounds sterling" : "Euros"],
    ["Access", location.access],
    ["Address", "None. This restaurant is fictional."],
  ];

  return (
    <>
      {location.photo && (
        <Photo id={location.photo} eager className="h-80 w-full md:h-[min(38rem,62svh)]" />
      )}
      <div
        className={`grid lg:grid-cols-[7fr_5fr] ${location.photo ? "border-t-2 border-brass" : ""}`}
      >
        <div className="gutter py-12 lg:py-20 3xl:pl-[calc((100vw-105rem)/2)]">
          <h1 className="font-display text-6xl leading-none font-medium break-words lg:text-8xl">
            {location.city}
          </h1>
          <p className="type-dish mt-3 text-ash">{location.name}</p>
          <p className="mt-8 max-w-[48ch] text-xl leading-relaxed">{location.intro}</p>
          {location.builtIn ? (
            <p className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href={`/reservations/?location=${location.slug}`} className="button-ember">
                Reserve in {location.city}
              </Link>
              <Link href={menuPath(location.slug)} className="link text-lg">
                See the {location.city} menu
              </Link>
            </p>
          ) : (
            <>
              <p className="mt-10">
                <Link href={menuAddress(location.slug)} className="link text-lg">
                  See the {location.city} menu
                </Link>
              </p>
              <p className="mt-6 border-l-2 border-brass pl-4 text-lg">
                Online booking for this restaurant is not available yet.
              </p>
            </>
          )}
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
        <Cities locations={others} className="text-4xl" />
      </nav>
    </>
  );
}
