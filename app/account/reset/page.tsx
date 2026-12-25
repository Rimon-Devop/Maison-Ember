import type { Metadata } from "next";
import Link from "next/link";
import { AccountPage } from "@/components/account/account-page";
import { ResetForm } from "@/components/account/forms";

export const metadata: Metadata = {
  title: "Forgot your password?",
  description: "Ask for a link to choose a new Maison Ember password.",
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <AccountPage
      title="Forgot your password?"
      intro={
        <>
          <p>We will email you a link to choose a new one.</p>
          <p className="mt-6">
            <Link href="/account/" className="link">
              Back to sign in
            </Link>
          </p>
        </>
      }
    >
      <ResetForm />
    </AccountPage>
  );
}
