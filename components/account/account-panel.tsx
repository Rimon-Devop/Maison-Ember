"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { signIn, signOut, useSession } from "@/lib/api/session";
import { getProfile, openGuestAccount, updateProfile } from "@/lib/api/staff";
import { AuthForm } from "./auth-form";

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

function Profile({ email }: { email: string | null }) {
  const [name, setName] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const load = useAction();
  const save = useAction();
  const leave = useAction();
  const { run } = load;

  useEffect(() => {
    void run(async () => {
      await openGuestAccount();
      setName((await getProfile())?.display_name ?? "");
    });
    // Load once for this person; the parent remounts the panel for anyone else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-labelledby="profile" className="max-w-[34rem]">
      <h2 id="profile" className="type-heading">
        Your details
      </h2>
      <p className="mt-5 text-lg break-words">Signed in as {email}</p>
      <div className="mt-6">
        <ErrorNote error={load.error} />
        {name === null && !load.error && <p role="status">Loading your details</p>}
        {name !== null && (
          <form
            className="grid gap-5"
            onSubmit={async (event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get("name"));
              setSaved(false);
              setSaved(await save.run(() => updateProfile(value)));
            }}
          >
            <div>
              <label htmlFor="display-name" className="mb-2 block font-semibold">
                Name
              </label>
              <input
                id="display-name"
                name="name"
                defaultValue={name}
                autoComplete="name"
                maxLength={80}
                aria-invalid={save.error?.fieldErrors.displayName ? true : undefined}
                aria-describedby="display-name-error"
                className="field"
              />
              <p id="display-name-error" className="mt-2 font-semibold text-ember">
                {save.error?.fieldErrors.displayName}
              </p>
            </div>
            <ErrorNote error={save.error?.code === "invalid" ? null : save.error} />
            <button type="submit" disabled={save.busy} className="button-ember justify-self-start">
              Save name
            </button>
            <p role="status">{saved && "Name saved."}</p>
          </form>
        )}
      </div>
      <p className="mt-8">Bookings and orders will appear here once they are connected.</p>
      <div className="mt-6 grid gap-4">
        <ErrorNote error={leave.error} />
        <button
          type="button"
          disabled={leave.busy}
          onClick={() => void leave.run(signOut)}
          className="link min-h-11 justify-self-start text-lg"
        >
          Sign out
        </button>
      </div>
    </section>
  );
}
