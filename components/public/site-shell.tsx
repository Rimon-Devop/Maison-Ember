"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { GuestLanguage, useLanguage } from "@/components/shared/language";
import { BACKEND_READY } from "@/lib/api/client";
import { PHOTOS_READY } from "@/lib/assets";
import { msg, t } from "@/lib/words";
import { SiteHeader } from "./site-header";
import { Announcement, FooterText } from "./site-text";

const FOOTER: { title: string; links: [href: string, label: string][] }[] = [
  {
    title: msg("Restaurants"),
    links: [
      ["/location/london/", msg("London")],
      ["/location/paris/", msg("Paris")],
      ["/location/amsterdam/", msg("Amsterdam")],
      ["/gallery/", msg("Gallery")],
    ],
  },
  {
    title: msg("Your visit"),
    links: [
      ["/reservations/", msg("Reserve a table")],
      ["/manage-booking/", msg("Manage a booking")],
      ["/order/", msg("Order for pickup")],
      ["/account/", msg("Your account")],
    ],
  },
  {
    title: msg("Help"),
    links: [
      ["/contact/", msg("Contact and questions")],
      ["/policies/", msg("Policies")],
      ["/admin/access/", msg("Staff area")],
      ["/demo/", msg("Behind the scenes")],
    ],
  },
];

export function SiteShell({
  children,
  overlayHeader,
}: {
  children: ReactNode;
  overlayHeader?: boolean;
}) {
  const language = useLanguage();
  return (
    <>
      <GuestLanguage />
      <a
        href="#main"
        className="sr-only z-30 bg-bone px-4 py-3 text-charcoal focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t("Skip to content")}
      </a>
      <aside
        aria-label={t("About this site")}
        className="no-print gutter-wide bg-pit py-2 text-sm text-ash"
      >
        {language === "nl" && (
          <span className="mr-2 font-semibold text-ivory">
            {t("Draft translation, not yet reviewed.")}
          </span>
        )}
        {BACKEND_READY
          ? t(
              "Fictional restaurant. Bookings and orders here are tests, so please use invented details.",
            )
          : t(
              "Fictional restaurant. Bookings, orders and inquiries are not connected in this copy.",
            )}
      </aside>
      <Announcement />
      <div className="relative">
        <SiteHeader overlay={overlayHeader} />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </div>
      <footer className="no-print border-t border-seam text-ash">
        <div className="gutter-wide grid gap-10 py-14 sm:grid-cols-3 lg:grid-cols-[2fr_1fr_1fr_1fr] lg:py-20">
          <p className="max-w-[44ch] sm:col-span-3 lg:col-span-1">
            <FooterText />
          </p>
          {FOOTER.map((group) => (
            <nav key={group.title} aria-label={t(group.title)}>
              <h2 className="font-semibold text-ivory">{t(group.title)}</h2>
              <ul className="mt-2">
                {group.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="inline-block py-1.5 hover:underline">
                      {t(label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="gutter-wide border-t border-seam py-6">
          {t("Independent concept by Sikder Creative Agency.")}
          {PHOTOS_READY &&
            " " + t("Photographs are computer-generated concept images, not a real venue.")}
        </p>
      </footer>
    </>
  );
}
