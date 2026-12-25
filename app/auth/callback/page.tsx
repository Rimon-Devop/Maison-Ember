import type { Metadata } from "next";
import Link from "next/link";
import { AccountPage } from "@/components/account/account-page";
import { EmailLinkPanel } from "@/components/account/email-link";

export const metadata: Metadata = {
  title: "Your email link",
  description: "Finish confirming an email address or changing a password.",
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <AccountPage
      title="Your email link"
      intro={
        <>
          <p>Links from our emails open here. Each one works once.</p>
          <p className="mt-6">
            <Link href="/account/" className="link">
              Back to sign in
            </Link>
          </p>
        </>
      }
    >
      <EmailLinkPanel />
    </AccountPage>
  );
}
