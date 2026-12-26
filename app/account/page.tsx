import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/shared/language";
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
            <T>
              An account keeps your bookings and orders in one place. You never need one to reserve
              a table or to order.
            </T>
          </p>
          <p className="mt-6">
            <Link href="/reservations/" className="link">
              <T>Reserve a table</T>
            </Link>
          </p>
        </>
      }
    >
      <AccountPanel />
    </AccountPage>
  );
}
