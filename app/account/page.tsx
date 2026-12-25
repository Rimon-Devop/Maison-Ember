import type { Metadata } from "next";
import Link from "next/link";
import { AccountPage } from "@/components/account/account-page";
import { AccountPanel } from "@/components/account/account-panel";

export const metadata: Metadata = {
  title: "Your account",
  description: "Guest accounts for Maison Ember, a fictional restaurant concept.",
};

export default function Page() {
  return (
    <AccountPage
      title="Your account"
      intro={
        <>
          <p>
            An account will keep your bookings, orders and vouchers in one place. You will never
            need one to reserve a table.
          </p>
          <p className="mt-6">
            <Link href="/reservations/" className="link">
              Try the booking steps
            </Link>
          </p>
        </>
      }
    >
      <AccountPanel />
    </AccountPage>
  );
}
