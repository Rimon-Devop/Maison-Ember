"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { signIn, signOut, useSession } from "@/lib/api/session";
import { getProfile, openGuestAccount } from "@/lib/api/staff";
import { DeleteAccount, Details } from "./account-details";
import { AuthForm } from "./auth-form";
import { MyVouchers } from "./my-vouchers";
import { Visits } from "./visits";

export function AccountPanel() {
  const session = useSession();
  if (session.status === "loading") return <p role="status">Checking your account</p>;
  if (session.status === "signed-out") {
    return (
      <div>
        <AuthForm
          title="Sign in"
          action="Sign in"
          password="current"
          onSubmit={({ email, password }) => signIn(email, password)}
        />
        <p className="mt-7 flex flex-wrap gap-x-8 gap-y-3 text-lg">
          <Link href="/account/register/" className="link">
            Create an account
          </Link>
          <Link href="/account/reset/" className="link">
            Forgot your password?
          </Link>
        </p>
      </div>
    );
  }
  if (session.user.isDemo) {
    return (
      <section>
        <h2 className="type-heading">A staff demo is open</h2>
        <p className="mt-5 text-lg">End the demo before you sign in to a guest account.</p>
        <p className="mt-5 text-lg">
          <Link href="/admin/access/" className="link">
            Go to the demo
          </Link>
        </p>
      </section>
    );
  }
  return <Profile key={session.user.id} email={session.user.email} />;
}

/** The guest's own page: their visits first, then what is kept about them. */
function Profile({ email }: { email: string | null }) {
  const [profile, setProfile] = useState<{ name: string } | null>(null);
  const load = useAction();
  const leave = useAction();
  const { run } = load;
  const open = () =>
    void run(async () => {
      await openGuestAccount();
      setProfile({ name: (await getProfile())?.display_name ?? "" });
    });

  useEffect(() => {
    open();
    // Load once for this person; the parent remounts the panel for anyone else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid min-w-0 gap-14">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-lg">
        <p className="min-w-0 break-words">Signed in as {email}</p>
        <button
          type="button"
          disabled={leave.busy}
          onClick={() => void leave.run(signOut)}
          className="link min-h-11"
        >
          Sign out
        </button>
        <ErrorNote error={leave.error} />
      </div>
      {load.error && (
        <div>
          <ErrorNote error={load.error} />
          <button type="button" onClick={open} className="link mt-2 min-h-11">
            Try again
          </button>
        </div>
      )}
      {!profile && !load.error && <p role="status">Loading your account</p>}
      {profile && (
        <>
          <Visits />
          <MyVouchers />
          <Details name={profile.name} />
          <DeleteAccount />
        </>
      )}
    </div>
  );
}
