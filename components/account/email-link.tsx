"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { toApiError } from "@/lib/api/errors";
import { confirmLink, setPassword, submitAppCode } from "@/lib/api/session";
import { t } from "@/lib/words";
import { AuthForm } from "./auth-form";

type EmailLink = { type: "signup" | "recovery"; hash: string } | "invalid";
let link: EmailLink | undefined;

/** Reads the one-time code once and removes it from the address bar and history. */
function readLink(): EmailLink {
  if (!link) {
    const values = new URLSearchParams(window.location.hash.slice(1));
    const [type, hash] = [values.get("type"), values.get("token_hash")];
    window.history.replaceState(window.history.state, "", window.location.pathname);
    link =
      (type === "signup" || type === "recovery") && hash && /^[A-Za-z0-9_-]{20,200}$/.test(hash)
        ? { type, hash }
        : "invalid";
  }
  return link;
}
const subscribe = () => () => {};

/** Waits for a click, because mail scanners open links and would use up the code. */
export function EmailLinkPanel() {
  useLanguage();
  const current = useSyncExternalStore(subscribe, readLink, () => null);
  const confirm = useAction();
  const [confirmed, setConfirmed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);

  if (!current) return <p role="status">{t("Reading your link")}</p>;
  if (current === "invalid") {
    return (
      <section>
        <h2 className="type-heading">{t("This link is not complete")}</h2>
        <p className="mt-5 text-lg">
          {t("Open the link from your email again, or ask for a new one.")}
        </p>
        <p className="mt-5 text-lg">
          <Link href="/account/reset/" className="link">
            {t("Ask for a new link")}
          </Link>
        </p>
      </section>
    );
  }
  if (finished) {
    return (
      <section role="status">
        <h2 className="type-heading">
          {current.type === "signup" ? t("Your email is confirmed") : t("Your password is changed")}
        </h2>
        <p className="mt-5 text-lg">
          <Link href="/account/" className="link">
            {t("Go to your account")}
          </Link>
        </p>
      </section>
    );
  }
  if (current.type === "recovery") {
    return (
      <AuthForm
        title={t("Choose a new password")}
        action={t("Change password")}
        email={false}
        password="new"
        code={needsCode}
        onSubmit={async ({ password, code }) => {
          // The code works once. If only the password is refused, the next try skips this step.
          if (!confirmed) {
            await confirmLink("recovery", current.hash);
            setConfirmed(true);
          }
          if (needsCode) {
            await submitAppCode(code);
            setNeedsCode(false);
          }
          try {
            await setPassword(password);
          } catch (cause) {
            // An email link alone cannot change a password that an authenticator app protects.
            if (toApiError(cause).code === "insufficient_aal") setNeedsCode(true);
            throw cause;
          }
          setFinished(true);
        }}
      />
    );
  }
  return (
    <section>
      <h2 className="type-heading">{t("Confirm your email")}</h2>
      <p className="mt-5 mb-6 text-lg">{t("One more step opens your account.")}</p>
      <ErrorNote error={confirm.error} />
      <button
        type="button"
        disabled={confirm.busy}
        className="button-ember mt-4"
        onClick={async () => {
          if (await confirm.run(() => confirmLink("signup", current.hash))) setFinished(true);
        }}
      >
        {t("Confirm my account")}
      </button>
    </section>
  );
}
