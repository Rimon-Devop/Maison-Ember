"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { startAppSetup, submitAppCode, type AppSetup } from "@/lib/api/session";
import { CONTROL, Field } from "./controls";

/** Owners and managers prove a second factor before any staff data loads. */
export function SecondStep({
  step,
  onDone,
}: {
  step: "setup" | "verify";
  onDone: () => Promise<void>;
}) {
  const { run, busy, error } = useAction();
  const [setup, setSetup] = useState<AppSetup | null>(null);

  if (step === "setup" && !setup) {
    return (
      <section>
        <h2 className="text-lg font-semibold">Protect your account first</h2>
        <p className="mt-2 mb-5">
          Your role needs a code from an authenticator app each time you sign in. Any common
          authenticator app on your phone works.
        </p>
        <ErrorNote error={error} />
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(async () => setSetup(await startAppSetup()))}
          className="button-ember mt-2"
        >
          Set up the app
        </button>
      </section>
    );
  }
  return (
    <section>
      <h2 className="text-lg font-semibold">
        {setup ? "Scan this code with your app" : "Enter the code from your app"}
      </h2>
      {setup && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a generated data address */}
          <img
            src={setup.qrCode}
            alt="QR code for your authenticator app"
            width={208}
            height={208}
            className="mt-4 border border-hairline bg-white p-2"
          />
          <p className="mt-4">
            Cannot scan it? Type this key into the app:{" "}
            <span className="font-semibold break-all">{setup.secret}</span>
          </p>
        </>
      )}
      <form
        className="mt-5 grid max-w-64 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get("code"));
          void run(async () => {
            await submitAppCode(code, setup?.factorId);
            await onDone();
          });
        }}
      >
        <Field id="app-code" label="Six-digit code">
          <input
            id="app-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\s*(\d\s*){6}"
            title="Six digits"
            required
            className={CONTROL}
          />
        </Field>
        <ErrorNote error={error} />
        <button type="submit" disabled={busy} className="button-ember">
          Continue
        </button>
      </form>
      {step === "verify" && (
        <p className="mt-5 text-stone">
          If you lost your phone, ask the person who runs this system to reset the second step.
        </p>
      )}
    </section>
  );
}
