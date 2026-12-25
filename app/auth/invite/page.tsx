import type { Metadata } from "next";
import Link from "next/link";
import { AccountPage } from "@/components/account/account-page";
import { InvitationPanel } from "@/components/account/invitation";

export const metadata: Metadata = {
  title: "Staff invitation",
  description: "Accept an invitation to work at a Maison Ember restaurant.",
  referrer: "no-referrer",
};

export default function Page() {
  return (
    <AccountPage
      title="Staff invitation"
      intro={
        <>
          <p>An owner or manager gave you this link. It works once.</p>
          <p className="mt-6">
            <Link href="/account/" className="link">
              Back to sign in
            </Link>
          </p>
        </>
      }
    >
      <InvitationPanel />
    </AccountPage>
  );
}
