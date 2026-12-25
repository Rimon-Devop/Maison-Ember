import type { Metadata } from "next";
import Link from "next/link";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { LOCATIONS, menuPath } from "@/features/demo/locations";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Order for pickup",
  description: "Pickup ordering for Maison Ember is planned and not connected yet.",
};

export default function OrderPage() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide grid gap-14 py-12 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <div>
          <h1 className="type-title">Order for pickup</h1>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed">
            Pickup orders will use the live menu, so prices and availability are always checked by
            the restaurant before you order.
          </p>
          <h2 className="type-dish mt-10">Read the menus now</h2>
          <ul className="mt-2">
            {LOCATIONS.map((location) => (
              <li key={location.slug}>
                <Link href={menuPath(location.slug)} className="link inline-block py-1.5 text-lg">
                  {location.city} menu
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <NotConnectedForm
          title="Start an order"
          notice="Ordering is not open yet. No order or payment can be made here."
          action="Choose dishes"
          fields={[
            { name: "location", label: "Restaurant", options: LOCATIONS.map((l) => l.city) },
            { name: "time", label: "Pickup time", options: ["As soon as possible"] },
          ]}
        />
      </div>
    </SiteShell>
  );
}
