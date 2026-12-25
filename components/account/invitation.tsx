"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ROLE_NAMES } from "@/components/dashboard/role-names";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { signOut, useSession } from "@/lib/api/session";
import { acceptInvitation, type Offer, previewInvitation } from "@/lib/api/staff";

let token: string | undefined;

/** Reads the secret once and removes it from the address bar and history. */
function readToken(): string {
  if (token === undefined || window.location.hash) {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(window.history.state, "", window.location.pathname);
    token = /^[A-Za-z0-9_-]{43}$/.test(value) ? value : (token ?? "");
  }
  return token;
}
const subscribe = () => () => {};

export function InvitationPanel() {
  const secret = useSyncExternalStore(subscribe, readToken, () => null);
  const session = useSession();
  if (secret === null || session.status === "loading") {
    return <p role="status">Reading your invitation</p>;
  }
  if (!secret) {
    return (
      <Message title="This link is not complete">
        <p>Open the whole link you were given, or ask for a new one.</p>
      </Message>
    );
  }
  if (session.status === "signed-out") {
    return (
      <Message title="Sign in first">
        <p>
          Use the email address that was invited. Then open your invitation link again, because it
          is not stored on this device.
        </p>
        <p className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
          <Link href="/account/" className="link">
            Sign in
          </Link>
          <Link href="/account/register/" className="link">
            Create an account
          </Link>
        </p>
      </Message>
    );
  }
  return <Answer key={session.user.id} secret={secret} email={session.user.email} />;
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="max-w-[34rem]">
      <h2 className="type-heading">{title}</h2>
      <div className="mt-5 text-lg">{children}</div>
    </section>
  );
}

function Answer({ secret, email }: { secret: string; email: string | null }) {
  const [offer, setOffer] = useState<Offer | null>();
  const [joined, setJoined] = useState(false);
  const load = useAction();
  const answer = useAction();
  const { run } = load;
  useEffect(() => {
    void run(async () => setOffer(await previewInvitation(secret)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` changes on every render
  }, [secret]);

  if (joined && offer) {
    return (
      <Message title={`Welcome to ${offer.restaurant}`}>
        <p role="status">Your staff access is ready.</p>
        <p className="mt-5">
          <Link href="/admin/access/" className="link">
            Go to the staff area
          </Link>
        </p>
      </Message>
    );
  }
  if (offer === undefined) {
    return (
      <div>
        <ErrorNote error={load.error} />
        {!load.error && <p role="status">Reading your invitation</p>}
      </div>
    );
  }
  if (offer === null) {
    return (
      <Message title="This invitation is not open">
        <p>It has expired, was withdrawn or was already used. Ask for a new one.</p>
      </Message>
    );
  }
  return (
    <Message title={`Join ${offer.restaurant}, ${offer.city}`}>
      <p>Your role will be {ROLE_NAMES[offer.role].toLowerCase()}.</p>
      {offer.right_account ? (
        <>
          <p className="mt-2 break-words">You are signed in as {email}.</p>
          <div className="mt-6 grid justify-items-start gap-4">
            <ErrorNote error={answer.error} />
            <button
              type="button"
              disabled={answer.busy}
              className="button-ember"
              onClick={async () => {
                if (await answer.run(() => acceptInvitation(secret))) setJoined(true);
              }}
            >
              Accept
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2">
            This invitation was made for another email address. Sign in with that one to accept it.
          </p>
          <div className="mt-6 grid justify-items-start gap-4">
            <ErrorNote error={answer.error} />
            <button
              type="button"
              disabled={answer.busy}
              className="link min-h-11"
              onClick={() => void answer.run(signOut)}
            >
              Sign out
            </button>
          </div>
        </>
      )}
    </Message>
  );
}
