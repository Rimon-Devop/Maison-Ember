"use client";

import Link from "next/link";
import { useLanguage } from "@/components/shared/language";
import { BACKEND_READY } from "@/lib/api/client";
import { msg, t } from "@/lib/words";

const FILES = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/recordings`;
const HOUSE = [
  msg("Bookings and the floor"),
  msg("An order at the till"),
  msg("Cooking and serving"),
  msg("A simulated payment"),
  msg("Stock that falls by itself"),
  msg("Reports, and what a cook may not see"),
];
const REAL = [
  [msg("Real"), msg("The pages, the database, the rules and the access of each role.")],
  [msg("Invented"), msg("The restaurants, guests, staff, prices and all numbers.")],
  [msg("Simulated"), msg("Payments. No card details are asked for and no money moves.")],
  [msg("Never sent"), msg("Email and text messages. The staff area shows what they would say.")],
] as const;

export function DemoView() {
  useLanguage();
  return (
    <>
      <div className="gutter-wide grid gap-6 py-12 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <h1 className="type-title">{t("One evening, seen from the kitchen side")}</h1>
        <div className="self-end">
          <p className="max-w-[56ch] text-lg text-ash">
            {t(
              "Maison Ember is a fictional restaurant with working software behind it. These films show that software running on a computer, without cuts.",
            )}
          </p>
          <p className="mt-5 max-w-[56ch] text-lg">
            {BACKEND_READY ? (
              <Link href="/admin/access/" className="button-ember">
                {t("Start a private demo")}
              </Link>
            ) : (
              t(
                "You cannot try it yourself at this address, because no database is connected here.",
              )
            )}
          </p>
        </div>
      </div>

      <section aria-labelledby="house-title" className="gutter-wide pb-16 lg:pb-24">
        <Film name="house" width={1920} height={1080} label={t("Film of the staff area")} />
        <div className="grid gap-6 pt-8 lg:grid-cols-2 lg:gap-20">
          <h2 id="house-title" className="type-heading">
            {t("The staff area")}
          </h2>
          <ol className="columns-2 gap-8 text-lg">
            {HOUSE.map((step) => (
              <li key={step} className="break-inside-avoid py-1">
                {t(step)}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="surface-paper gutter-wide grid gap-12 py-14 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-20 lg:py-24">
        <Film name="phone" width={586} height={1266} label={t("Film of a guest on a phone")} />
        <div className="self-center">
          <h2 className="type-heading">{t("The guest on a phone")}</h2>
          <p className="mt-4 max-w-[52ch] text-lg">
            {t(
              "A guest books a table, moves it to a later time, fills an order for pickup and changes the language.",
            )}
          </p>
          <h2 className="type-heading mt-12">{t("What is real here")}</h2>
          <dl className="mt-5 max-w-[60ch]">
            {REAL.map(([name, text]) => (
              <div
                key={name}
                className="grid gap-x-8 border-t border-crease py-4 sm:grid-cols-[8rem_1fr]"
              >
                <dt className="text-lg font-semibold">{t(name)}</dt>
                <dd className="text-lg">{t(text)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </>
  );
}

/** The films have no sound. The lines under the picture are the captions. */
function Film({
  name,
  label,
  width,
  height,
}: {
  name: string;
  label: string;
  width: number;
  height: number;
}) {
  return (
    <video
      controls
      playsInline
      muted
      preload="none"
      width={width}
      height={height}
      poster={`${FILES}/${name}.webp`}
      aria-label={label}
      className={`h-auto w-full bg-pit ${height > width ? "max-w-88 border border-crease" : ""}`}
    >
      <source src={`${FILES}/${name}.mp4`} type="video/mp4" />
      <track default kind="captions" srcLang="en" label="English" src={`${FILES}/${name}.vtt`} />
    </video>
  );
}
