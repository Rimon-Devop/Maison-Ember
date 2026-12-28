"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/shared/language";
import { Photo } from "@/components/shared/photo";
import { menuAddress, qrCardAddress } from "@/features/locations/public";
import {
  allergensOf,
  allergenText,
  type Diet,
  filterMenu,
  type Menu,
  type MenuItem,
} from "@/features/menus/menu";
import { usePublicLocations } from "@/lib/api/public";
import { type PublishedStatus, useMenu } from "@/lib/api/public-documents";
import { formatMinor, type Currency } from "@/lib/money";
import { msg, t } from "@/lib/words";

const DIETS: { value: Diet; label: string }[] = [
  { value: "vegetarian", label: msg("Vegetarian") },
  { value: "vegan", label: msg("Vegan") },
  { value: "pescatarian", label: msg("Pescatarian") },
];

/** /menu/restaurant/?slug=, the form that restaurants added after the build use. */
export function MenuFromQuery() {
  return <MenuBoard slug={useSearchParams().get("slug") ?? ""} />;
}

export function MenuBoard({ slug }: { slug: string }) {
  useLanguage();
  const { status, value: menu } = useMenu(slug);
  const places = usePublicLocations();
  const location = places.locations.find((item) => item.slug === slug);
  if (menu && location) return <Board menu={menu} status={status} slug={slug} />;
  const waiting = status === "checking" || places.status === "checking";
  return (
    <div className="gutter-wide min-h-[60svh] py-20 lg:py-28">
      <h1 className="type-title">{waiting ? t("Finding this menu") : t("Choose a menu")}</h1>
      <p role="status" className="mt-5 text-lg text-ash">
        {waiting && t("One moment.")}
        {!waiting &&
          (status === "unavailable"
            ? t("We could not load this menu just now. Try again later, or choose one of these.")
            : location
              ? t("{city} has not published a menu yet.", { city: t(location.city) })
              : t("This link does not match a restaurant that is open to guests."))}
      </p>
      {!waiting && (
        <div className="mt-8">
          <Restaurants slug="" address={menuAddress} />
        </div>
      )}
    </div>
  );
}

/** Switches between restaurants. Shared by the menu and the printable card. */
export function Restaurants({
  slug,
  address,
}: {
  slug: string;
  address: (slug: string) => string;
}) {
  useLanguage();
  const { locations } = usePublicLocations();
  return (
    <nav aria-label={t("Restaurant")} className="no-print">
      <ul className="flex flex-wrap gap-x-6">
        {locations.map((item) => (
          <li key={item.slug}>
            <Link
              href={address(item.slug)}
              scroll={false}
              aria-current={item.slug === slug ? "true" : undefined}
              className="block py-1 text-2xl font-medium tracking-tight opacity-80 hover:opacity-100 aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-8 aria-[current]:opacity-100"
            >
              {t(item.city)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Board({ menu, status, slug }: { menu: Menu; status: PublishedStatus; slug: string }) {
  useLanguage();
  const { locations } = usePublicLocations();
  const location = locations.find((item) => item.slug === slug);
  const [diet, setDiet] = useState<Diet | null>(null);
  const [without, setWithout] = useState<string[]>([]);
  const [reading, setReading] = useState(menu.sections[0]?.id ?? "");
  const sections = filterMenu(menu.sections, { diet, without });
  const count = sections.reduce((sum, section) => sum + section.items.length, 0);
  const filtered = diet !== null || without.length > 0;
  const visibleIds = sections.map((section) => section.id).join(" ");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((entry) => entry.isIntersecting);
        if (current) setReading(current.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const id of visibleIds.split(" ")) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [visibleIds]);

  // Sections without their own photograph keep the previous one.
  let photo = "A08";
  for (const section of menu.sections) {
    if (section.photo) photo = section.photo;
    if (section.id === reading) break;
  }

  function clear() {
    setDiet(null);
    setWithout([]);
  }

  return (
    <div className="grid lg:grid-cols-[5fr_7fr]">
      <div className="no-print">
        <div className="lg:sticky lg:top-0 3xl:pl-[calc((100vw-105rem)/2-6rem)]">
          <div className="gutter pt-10 pb-8 lg:pt-14 lg:pr-14">
            <h1 className="type-title">{t("A menu shaped by the fire")}</h1>
            <p className="mt-4 text-lg text-ash">
              {t("Choose individual plates or explore the tasting menu.")}
            </p>
          </div>
          <div className="lg:pr-14 lg:pb-14 lg:pl-[clamp(1.25rem,5.55vw,6rem)]">
            <Photo
              id={photo}
              eager
              sizes="(min-width: 1024px) 42vw, 100vw"
              className="h-64 w-full lg:h-[min(34rem,calc(100svh-24rem))]"
            />
          </div>
        </div>
      </div>

      <div className="surface-paper px-5 py-8 md:px-10 lg:py-14 lg:pr-[clamp(1.25rem,5.55vw,6rem)] lg:pl-16">
        <div className="max-w-[58.5rem]">
          <p className="type-heading hidden print:block">Maison Ember</p>
          <Restaurants slug={slug} address={menuAddress} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6">
            <p>
              {t("{name}, {city}. Prices in", {
                name: location?.name ?? "",
                city: t(location?.city ?? ""),
              })}{" "}
              {menu.currency === "GBP" ? t("pounds") : t("euros")}.
            </p>
            <p className="no-print flex gap-6">
              <button type="button" onClick={() => window.print()} className="link min-h-11">
                {t("Print menu")}
              </button>
              <Link href={qrCardAddress(slug)} className="link inline-flex min-h-11 items-center">
                {t("QR card")}
              </Link>
            </p>
          </div>

          {status === "unavailable" && (
            <p role="status" className="mt-4 border-l-3 border-ember pl-4 text-lg">
              {t(
                "We could not load the latest menu. Prices and dishes may have changed since this copy.",
              )}
            </p>
          )}

          <nav aria-label={t("Menu sections")} className="no-print mt-4 border-b border-stone">
            <ul className="flex flex-wrap gap-x-6">
              {menu.sections.map((section) => {
                const available = visibleIds.split(" ").includes(section.id);
                return (
                  <li key={section.id}>
                    {available ? (
                      <a
                        href={`#${section.id}`}
                        aria-current={reading === section.id ? "true" : undefined}
                        className="-mb-px block border-b-3 border-transparent py-2.5 hover:border-crease aria-[current]:border-charcoal aria-[current]:font-semibold"
                      >
                        {t(section.title)}
                      </a>
                    ) : (
                      <span className="block py-2.5 text-ink-soft line-through">
                        {t(section.title)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <details className="no-print group mt-5 border-b border-crease pb-5">
            <summary className="flex min-h-11 items-center justify-between gap-4 font-semibold">
              <span>{t("Diet and allergens")}</span>
              <span className="link font-normal group-open:hidden">{t("Show filters")}</span>
              <span className="link hidden font-normal group-open:inline">{t("Hide filters")}</span>
            </summary>
            <div className="mt-3 grid gap-6 sm:grid-cols-2">
              <fieldset>
                <legend className="font-semibold">{t("Show dishes that are")}</legend>
                {[{ value: null, label: t("Any") }, ...DIETS].map((option) => (
                  <label key={option.label} className="flex min-h-11 items-center gap-3">
                    <input
                      type="radio"
                      name="diet"
                      checked={diet === option.value}
                      onChange={() => setDiet(option.value)}
                      className="size-5 accent-charcoal"
                    />
                    {t(option.label)}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend className="font-semibold">{t("Leave out dishes with")}</legend>
                <div className="grid grid-cols-2">
                  {allergensOf(menu.sections).map((allergen) => (
                    <label key={allergen} className="flex min-h-11 items-center gap-3">
                      <input
                        type="checkbox"
                        checked={without.includes(allergen)}
                        onChange={(event) =>
                          setWithout(
                            event.target.checked
                              ? [...without, allergen]
                              : without.filter((item) => item !== allergen),
                          )
                        }
                        className="size-5 accent-charcoal"
                      />
                      {t(allergen)}
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-sm text-ink-soft">
                  {t("Dishes with unverified allergens are left out too.")}
                </p>
              </fieldset>
            </div>
          </details>

          <div className="mt-4 flex min-h-11 items-center gap-5">
            <p role="status">
              {count === 1 ? t("1 item") : t("{count} items", { count })}
              {filtered ? " " + t("match your filters") : " " + t("on the menu")}
            </p>
            {filtered && (
              <button type="button" onClick={clear} className="no-print link min-h-11">
                {t("Clear filters")}
              </button>
            )}
          </div>

          {sections.length === 0 && (
            <p className="mt-8 text-lg">
              {t(
                "No dishes match these filters. Remove one, or ask staff what the kitchen can prepare.",
              )}
            </p>
          )}
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-title`}
              className="pt-8"
            >
              <h2 id={`${section.id}-title`} className="type-heading">
                {t(section.title)}
              </h2>
              <ul className="mt-2">
                {section.items.map((dish) => (
                  <DishRow
                    key={dish.code}
                    dish={dish}
                    currency={menu.currency}
                    soldOut={menu.soldOut.includes(dish.code)}
                  />
                ))}
              </ul>
            </section>
          ))}
          <p className="mt-10 max-w-[60ch]">
            {t(
              "Dishes, prices and allergens are sample data. Ask staff before ordering; cross-contact cannot be ruled out.",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

export function DishRow({
  dish,
  currency,
  soldOut,
}: {
  dish: MenuItem;
  currency: Currency;
  soldOut: boolean;
}) {
  useLanguage();
  const label = DIETS.find((diet) => diet.value === dish.diet)?.label;
  return (
    <li className="break-inside-avoid border-b border-crease py-4">
      <div className="flex items-baseline justify-between gap-6">
        <h3 className={`type-dish ${soldOut ? "text-ink-soft" : ""}`}>{t(dish.name)}</h3>
        <p className="shrink-0 font-semibold tabular-nums">
          {soldOut
            ? t("Not available")
            : dish.price === null
              ? t("No price yet")
              : formatMinor(dish.price, currency)}
        </p>
      </div>
      <p className="mt-1 text-ink-soft">{t(dish.description)}</p>
      {dish.choices.map((choice) => (
        <p key={choice.name} className="text-ink-soft">
          {t(choice.name)}:{" "}
          {choice.options
            .map((option) =>
              option.price > 0
                ? t("{name} ({price} more)", {
                    name: t(option.name),
                    price: formatMinor(option.price, currency),
                  })
                : t(option.name),
            )
            .join(", ")}
        </p>
      ))}
      <p className="text-sm text-ink-soft">
        {label ? `${t(label)}. ` : ""}
        {allergenText(dish)}
      </p>
    </li>
  );
}
