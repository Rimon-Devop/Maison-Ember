import type { Metadata } from "next";
import Link from "next/link";
import { NotConnectedForm } from "@/components/public/not-connected-form";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Your account",
  description: "Guest accounts for Maison Ember are planned and not connected yet.",
};

export default function AccountPage() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide grid gap-14 py-12 lg:grid-cols-2 lg:gap-20 lg:py-20">
        <div>
          <h1 className="type-title">Your account</h1>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed">
            An account will keep your bookings, orders and vouchers in one place. You will never
            need one to reserve a table.
          </p>
          <p className="mt-6">
            <Link href="/reservations/" className="link text-lg">
              Try the booking steps
            </Link>
          </p>
        </div>
        <NotConnectedForm
          title="Sign in"
          notice="Accounts are not open yet. Please do not enter a real password anywhere on this site."
          action="Sign in"
          fields={[
            { name: "email", label: "Email", type: "email" },
            { name: "password", label: "Password", type: "password" },
          ]}
        />
      </div>
    </SiteShell>
  );
}
