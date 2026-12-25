"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { encode } from "uqr";
import { Wordmark } from "@/components/brand/wordmark";
import { LOCATIONS, findLocation, menuPath } from "@/features/demo/locations";

const never = () => () => {};

export function QrCard() {
  const location = findLocation(useSearchParams().get("slug"));
  const origin = useSyncExternalStore(
    never,
    () => window.location.origin,
    () => null,
  );
  if (!origin) return null;

  const address = `${origin}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${menuPath(location.slug)}`;
  const { data, size } = encode(address, { ecc: "M", border: 4 });
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");

  return (
    <div className="surface-paper gutter-wide py-12 lg:py-20 print:p-0">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-20">
        <div className="no-print max-w-[40rem] min-w-0">
          <h1 className="type-title">Menu card for the table</h1>
          <p className="mt-5 text-lg">
            Guests scan the code to read the {location.city} menu on their phone. The code opens the
            menu only; it cannot place an order.
          </p>
          <nav aria-label="Restaurant" className="mt-8">
            <ul className="flex flex-wrap gap-x-6">
              {LOCATIONS.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/qr-menu/?slug=${item.slug}`}
                    scroll={false}
                    aria-current={item.slug === location.slug ? "true" : undefined}
                    className="block py-1 font-display text-3xl font-medium text-ink-soft hover:text-charcoal aria-[current]:text-charcoal aria-[current]:underline aria-[current]:decoration-2 aria-[current]:underline-offset-8"
                  >
                    {item.city}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-8">The code points to this address:</p>
          <p className="mt-1 font-semibold break-all">{address}</p>
          <p className="mt-3 text-ink-soft">
            It uses the address you are on now, so print cards only from the published site.
          </p>
          <button type="button" onClick={() => window.print()} className="button-ember mt-8">
            Print card
          </button>
        </div>
        <section
          aria-label={`${location.city} menu card`}
          className="mx-auto w-full max-w-88 border border-stone bg-white px-5 py-10 sm:px-8 text-center text-charcoal lg:mx-0 print:mx-auto"
        >
          <Wordmark className="mx-auto w-full max-w-60" />
          <p className="mt-2">{location.city}</p>
          <svg
            role="img"
            aria-label={`QR code for the ${location.city} menu`}
            viewBox={`0 0 ${size} ${size}`}
            shapeRendering="crispEdges"
            className="mt-4 w-full"
            data-qr
          >
            <path fill="#fff" d={`M0 0h${size}v${size}h-${size}z`} />
            <path fill="#000" d={path} />
          </svg>
          <p className="type-dish mt-4">Scan to read the menu</p>
        </section>
      </div>
    </div>
  );
}
