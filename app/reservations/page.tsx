import type { Metadata } from "next";
import { Suspense } from "react";
import { T } from "@/components/shared/language";
import { ReservationSteps } from "@/components/booking/reservation-steps";
import { SiteShell } from "@/components/public/site-shell";
import { findable } from "@/lib/seo";

export const metadata: Metadata = findable("/reservations/", {
  title: "Reserve a table",
  description: "Choose a restaurant, party size, date and time.",
});

export default function ReservationsPage() {
  return (
    <SiteShell>
      <Suspense
        fallback={
          <div className="surface-paper gutter-wide min-h-[60svh] py-16">
            <h1 className="type-title">
              <T>Reserve a table</T>
            </h1>
            <p className="mt-4 text-lg">
              <T>Loading the reservation form.</T>
            </p>
          </div>
        }
      >
        <ReservationSteps />
      </Suspense>
    </SiteShell>
  );
}
