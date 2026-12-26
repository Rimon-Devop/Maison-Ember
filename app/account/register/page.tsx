import type { Metadata } from "next";
import Link from "next/link";
import { T } from "@/components/shared/language";
import { AccountPage } from "@/components/account/account-page";
import { RegisterForm } from "@/components/account/forms";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a guest account at Maison Ember, a fictional restaurant concept.",
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <AccountPage
      title="Create an account"
      intro={
        <>
          <p>
            <T>
              Maison Ember is a portfolio concept, so please do not share anything private here.
            </T>
          </p>
          <p className="mt-6">
            <Link href="/account/" className="link">
              <T>Back to sign in</T>
            </Link>
          </p>
        </>
      }
    >
      <RegisterForm />
    </AccountPage>
  );
}
