"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useLanguage } from "@/components/shared/language";
import { BUILT_LOCATIONS } from "@/features/locations/public";
import { addDays, guestCount, localToday } from "@/features/reservations/request";
import { usePublicLocations } from "@/lib/api/public";
import { rememberRestaurant, useChosenRestaurant } from "@/lib/chosen-restaurant";
import { useNow } from "@/lib/use-now";
import { t } from "@/lib/words";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/**
 * What a guest chose while the scripts were still loading. Without this, taking over the built page
 * would switch the list back to the first restaurant.
 */
function pickedEarly(): string | null {
  if (typeof document === "undefined") return null;
  const list = document.querySelector<HTMLSelectElement>("#pass-restaurant");
  return list && !list.selectedOptions[0]?.defaultSelected ? list.value : null;
}

/** The home page booking controls, set directly on the brass line. */
export function PassBooking() {
  useLanguage();
  const router = useRouter();
  const now = useNow();
  const [picked, setSlug] = useState(pickedEarly);
  const chosen = useChosenRestaurant();
  const open = usePublicLocations().locations.filter((location) => location.takesBookings);
  const places = open.length > 0 ? open : BUILT_LOCATIONS;
  const place = places.find((item) => item.slug === (picked ?? chosen)) ?? places[0]!;
  const today = now ? localToday(place.timeZone, now) : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    for (const name of ["location", "guests", "date"]) query.set(name, String(data.get(name)));
    router.push(`/reservations/?${query}`);
  }

  return (
    <form
      action={`${basePath}/reservations/`}
      onSubmit={submit}
      aria-label={t("Find a table")}
      className="gutter-wide grid grid-cols-2 gap-x-5 gap-y-4 py-5 lg:grid-cols-[1.4fr_0.8fr_1.1fr_auto] lg:items-end lg:gap-x-8 lg:py-7"
    >
      <label className="col-span-2 block border-b border-seam lg:col-span-1 lg:border-r lg:border-b-0 lg:pr-8">
        <span className="text-sm text-brass">{t("Restaurant")}</span>
        <select
          id="pass-restaurant"
          name="location"
          value={place.slug}
          onChange={(event) => {
            setSlug(event.target.value);
            rememberRestaurant(event.target.value);
          }}
          className="pass-field"
        >
          {places.map((location) => (
            <option key={location.slug} value={location.slug}>
              {t(location.city)}, {location.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block border-seam max-[359px]:col-span-2 max-[359px]:border-b min-[360px]:border-r min-[360px]:pr-5 lg:pr-8">
        <span className="text-sm text-brass">{t("Guests")}</span>
        <select name="guests" defaultValue="2" className="pass-field">
          {Array.from({ length: place.maxParty }, (_, i) => i + 1).map((count) => (
            <option key={count} value={count}>
              {guestCount(count)}
            </option>
          ))}
        </select>
      </label>
      <label className="block min-w-0 max-[359px]:col-span-2">
        <span className="text-sm text-brass">{t("Date")}</span>
        <input
          type="date"
          name="date"
          required
          min={today}
          max={today && addDays(today, place.windowDays)}
          className="pass-field"
        />
      </label>
      <button type="submit" className="button-ember col-span-2 lg:col-span-1 lg:min-h-15 lg:px-9">
        {t("Find a table")}
      </button>
    </form>
  );
}
