import type { Metadata } from "next";
import { Suspense } from "react";
import { ReservationSteps } from "@/components/booking/reservation-steps";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Reserve a table",
  description: "Choose a restaurant, party size and date. Booking is not connected yet.",
};

export default function ReservationsPage() {
  return (
    <SiteShell>
      <Suspense
        fallback={
          <div className="surface-paper gutter-wide min-h-[60svh] py-16">
            <h1 className="type-title">Reserve a table</h1>
            <p className="mt-4 text-lg">Loading the reservation form.</p>
          </div>
        }
      >
        <ReservationSteps />
      </Suspense>
    </SiteShell>
  );
}
