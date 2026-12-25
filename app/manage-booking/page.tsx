import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Manage a booking",
  description: "Change or cancel a Maison Ember booking. Not connected yet.",
};

export default function ManageBookingPage() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide min-h-[60svh] py-12 lg:py-20">
        <h1 className="type-title">Manage a booking</h1>
        <p className="mt-6 max-w-[60ch] border-l-3 border-ember pl-4 text-lg">
          Bookings are not connected yet, so there is nothing to manage.
        </p>
        <p className="mt-6 max-w-[60ch] text-lg leading-relaxed">
          Later, each confirmation will include a private link that opens your booking here. A
          reference number alone will not open it, because someone else could guess it.
        </p>
        <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-lg">
          <Link href="/reservations/" className="link">
            Try the booking steps
          </Link>
          <Link href="/policies/#cancellation" className="link">
            Read the cancellation policy
          </Link>
        </p>
      </div>
    </SiteShell>
  );
}
