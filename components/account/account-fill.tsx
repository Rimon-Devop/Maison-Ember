"use client";

import { useState, useSyncExternalStore } from "react";
import { useAction } from "@/components/shared/use-action";
import { storedSession } from "@/lib/api/guest-call";
import { getPreferences, type Preferences } from "@/lib/api/orders";
import { getSignedInEmail } from "@/lib/api/session";
import { getProfile, openGuestAccount } from "@/lib/api/staff";

export interface SavedDetails extends Preferences {
  name: string;
  email: string | null;
}
const never = () => () => {};

/** Offers a signed-in guest their own details for a form. Nothing is filled in unasked. */
export function AccountFill({ onFill }: { onFill: (details: SavedDetails) => void }) {
  const guest = useSyncExternalStore(
    never,
    () => storedSession()?.isDemo === false,
    () => false,
  );
  const { run, busy, error } = useAction();
  const [done, setDone] = useState(false);
  if (!guest) return null;
  return (
    <div className="sm:col-span-2">
      <button
        type="button"
        disabled={busy}
        className="link min-h-11 font-semibold"
        onClick={async () =>
          setDone(
            await run(async () => {
              await openGuestAccount();
              const [profile, preferences, email] = await Promise.all([
                getProfile(),
                getPreferences(),
                getSignedInEmail(),
              ]);
              onFill({ ...preferences, name: profile?.display_name ?? "", email });
            }),
          )
        }
      >
        Use the details from my account
      </button>
      <p role="status">
        {error && "Your details could not be loaded. Type them instead."}
        {done && !error && "Filled in. Check them before you continue."}
      </p>
    </div>
  );
}
