import type { Metadata } from "next";
import { ManageBooking } from "@/components/booking/manage-booking";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Manage a booking",
  description: "Change or cancel a Maison Ember booking with your private link.",
};

export default function ManageBookingPage() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide min-h-[60svh] py-12 lg:py-20">
        <ManageBooking />
      </div>
    </SiteShell>
  );
}
