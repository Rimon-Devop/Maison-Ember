import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/shared/language";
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
          <p>
            <T>We will email you a link to choose a new one.</T>
          </p>
          <p className="mt-6">
            <Link href="/account/" className="link">
              <T>Back to sign in</T>
            </Link>
          </p>
        </>
      }
    >
      <ResetForm />
    </AccountPage>
  );
}
