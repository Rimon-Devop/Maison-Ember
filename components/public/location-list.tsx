"use client";

import Link from "next/link";
import { publicPath, StaleNote } from "@/components/public/location-detail";
import { useLanguage, Words } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { describeHours } from "@/features/locations/hours";
import { menuAddress } from "@/features/locations/public";
import { usePublicLocations } from "@/lib/api/public";
import { t } from "@/lib/words";

export function LocationList() {
  useLanguage();
  const { status, locations } = usePublicLocations();
  const hours = new Set(locations.map((item) => describeHours(item.hours).join(". ")));
  const [shared] = hours;
  return (
    <>
      <StaleNote status={status} />
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">
          {locations.length === 3 ? t("Three cities, one hearth") : t("Every city, one hearth")}
        </h1>
        <p className="mt-4 max-w-[60ch] text-lg text-ash">
          {t("Each restaurant has its own room, menu prices and calendar.")}
          {hours.size === 1 &&
            " " + t("All of them open {hours}, local time.", { hours: shared ?? "" })}
        </p>
      </div>
      <ul>
        {locations.map((location, index) => (
          <li
            key={location.slug}
            className="grid border-t-2 border-brass lg:grid-cols-[7fr_5fr] lg:even:grid-cols-[5fr_7fr]"
          >
            {location.photo ? (
              <Photo
                id={location.photo}
                sizes="(min-width: 1024px) 58vw, 100vw"
                eager={index === 0}
                className={`h-64 w-full sm:h-88 lg:h-120 ${index % 2 ? "lg:order-2" : ""}`}
              />
            ) : (
              <div className={`hidden bg-pit lg:block ${index % 2 ? "lg:order-2" : ""}`} />
            )}
            <div
              className={`gutter self-end py-10 lg:py-14 ${index % 2 ? "3xl:pl-[calc((100vw-105rem)/2)]" : "lg:pl-14"}`}
            >
              <h2 className="font-display text-6xl leading-none font-medium lg:text-7xl">
                {t(location.city)}
              </h2>
              <p className="type-dish mt-2 text-ash">{location.name}</p>
              <p className="mt-5 max-w-[46ch] text-lg">
                <Words>{location.intro}</Words>
              </p>
              {hours.size > 1 && (
                <p className="mt-3">
                  {t("Open {hours}.", { hours: describeHours(location.hours).join(". ") })}
                </p>
              )}
              <p className="mt-6 flex flex-wrap gap-x-7 gap-y-3">
                <Link href={publicPath(location)} className="link">
                  {t("About {name}", { name: location.name })}
                </Link>
                <Link href={menuAddress(location.slug)} className="link">
                  {t("{city} menu", { city: t(location.city) })}
                </Link>
                {location.takesBookings && (
                  <Link href={`/reservations/?location=${location.slug}`} className="link">
                    {t("Reserve in {city}", { city: t(location.city) })}
                  </Link>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
