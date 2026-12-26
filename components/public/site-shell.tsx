import Link from "next/link";
import type { ReactNode } from "react";
import { PHOTOS_READY } from "@/lib/assets";
import { BACKEND_READY } from "@/lib/api/client";
import { SiteHeader } from "./site-header";
import { Announcement, FooterText } from "./site-text";

const FOOTER: { title: string; links: [href: string, label: string][] }[] = [
  {
    title: "Restaurants",
    links: [
      ["/location/london/", "London"],
      ["/location/paris/", "Paris"],
      ["/location/amsterdam/", "Amsterdam"],
      ["/gallery/", "Gallery"],
    ],
  },
  {
    title: "Your visit",
    links: [
      ["/reservations/", "Reserve a table"],
      ["/manage-booking/", "Manage a booking"],
      ["/order/", "Order for pickup"],
      ["/account/", "Your account"],
    ],
  },
  {
    title: "Help",
    links: [
      ["/contact/", "Contact and questions"],
      ["/policies/", "Policies"],
      ["/admin/access/", "Staff area"],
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
  return (
    <>
      <a
        href="#main"
        className="sr-only z-30 bg-bone px-4 py-3 text-charcoal focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside
        aria-label="About this site"
        className="no-print gutter-wide bg-pit py-2 text-sm text-ash"
      >
        {BACKEND_READY
          ? "Fictional restaurant. Bookings and orders here are tests, so please use invented details."
          : "Fictional restaurant. Bookings, orders and inquiries are not connected in this copy."}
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
            <nav key={group.title} aria-label={group.title}>
              <h2 className="font-semibold text-ivory">{group.title}</h2>
              <ul className="mt-2">
                {group.links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="inline-block py-1.5 hover:underline">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="gutter-wide border-t border-seam py-6">
          Independent concept by Sikder Creative Agency.
          {PHOTOS_READY && " Photographs are computer-generated concept images, not a real venue."}
        </p>
      </footer>
    </>
  );
}
