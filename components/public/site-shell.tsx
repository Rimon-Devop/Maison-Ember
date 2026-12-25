import Link from "next/link";
import type { ReactNode } from "react";
import { SiteHeader } from "./site-header";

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
      <p className="no-print gutter-wide bg-pit py-2 text-sm text-ash">
        Design prototype. Booking is not connected yet.
      </p>
      <div className="relative">
        <SiteHeader overlay={overlayHeader} />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </div>
      <footer className="no-print gutter-wide flex flex-col gap-4 border-t border-seam py-10 text-ash md:flex-row md:justify-between md:gap-16">
        <p className="max-w-[62ch]">
          Maison Ember is a fictional hospitality concept. This prototype takes no reservations,
          orders or payments.
        </p>
        <p className="shrink-0">
          Independent concept by Sikder Creative Agency.
          <br />
          <Link href="/admin/" className="link">
            Staff overview prototype
          </Link>
        </p>
      </footer>
    </>
  );
}
