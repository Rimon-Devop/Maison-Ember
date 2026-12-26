"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { storedSession } from "@/lib/api/guest-call";
import { claimLink } from "@/lib/api/orders";
import { type GuestLink, isSecret, keepLink, linkAddress } from "@/lib/guest-links";
import { t } from "@/lib/words";

/** Parts shared by the pages behind a private link. */

/** Handles loading, a wrong link and an unreachable server for both kinds of link. */
export function Opened<T>({
  link,
  title,
  closed,
  open,
  children,
}: {
  link: GuestLink;
  title: string;
  /** Shown when the link opens nothing. */
  closed: ReactNode;
  open: (token: string) => Promise<T | null>;
  children: (value: T, reload: () => void) => ReactNode;
}) {
  useLanguage();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useLoad(`${link.token} ${attempt}`, async () => ({
    value: await open(link.token),
  }));
  const reload = () => setAttempt((current) => current + 1);
  if (error) {
    return (
      <>
        <h1 className="type-title">{title}</h1>
        <div className="mt-6 text-lg">
          <ErrorNote error={error} />
          <button type="button" onClick={reload} className="link mt-3 min-h-11">
            {t("Try again")}
          </button>
        </div>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <h1 className="type-title">{title}</h1>
        <p role="status" className="mt-5 text-lg">
          {t("Opening your link")}
        </p>
      </>
    );
  }
  return data.value ? children(data.value, reload) : closed;
}

export function Facts({ facts }: { facts: readonly (readonly [string, string])[] }) {
  return (
    <dl className="mt-8">
      {facts.map(([term, detail]) => (
        <div key={term} className="border-b border-crease py-3 sm:grid sm:grid-cols-[9rem_1fr]">
          <dt className="font-semibold">{term}</dt>
          <dd className="min-w-0 break-words whitespace-pre-line">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The link to keep, or the way back to the account for someone who came from there. */
export function PrivateLink({ link, inAccount = false }: { link: GuestLink; inAccount?: boolean }) {
  if (!isSecret(link)) return <FromAccount />;
  return <SecretLink link={link} inAccount={inAccount} />;
}

function SecretLink({ link, inAccount }: { link: GuestLink; inAccount: boolean }) {
  useLanguage();
  const [copied, setCopied] = useState<boolean | null>(null);
  const address = linkAddress(link);
  return (
    <section aria-labelledby="private-link" className="bg-bone px-6 py-7 lg:px-8">
      <h2 id="private-link" className="type-heading">
        {t("Keep this link")}
      </h2>
      <p className="mt-3">
        {inAccount
          ? t("This is also in your account.") + " "
          : t("It is the only way back to this page.") + " "}
        {t("Anyone who has it can change or cancel, so do not share it. No email is sent.")}
      </p>
      <label htmlFor="link" className="mt-5 mb-2 block font-semibold">
        {t("Private link")}
      </label>
      <input
        id="link"
        readOnly
        value={address}
        onFocus={(event) => event.target.select()}
        className="field"
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-5">
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(address).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
          className="link min-h-11 font-semibold"
        >
          {t("Copy the link")}
        </button>
        <button type="button" onClick={() => keepLink(null)} className="link min-h-11">
          {t("Forget it in this tab")}
        </button>
        <p role="status">
          {copied === true && t("Copied.")}
          {copied === false && t("Copying did not work. Select the link above instead.")}
        </p>
      </div>
      {!inAccount && <AddToAccount token={link.token} />}
    </section>
  );
}

export function ChangeError({
  error,
  reload,
}: {
  error: ReturnType<typeof useAction>["error"];
  reload: () => void;
}) {
  useLanguage();
  return (
    <div className="grid justify-items-start gap-2 empty:hidden">
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      {Object.values(error?.fieldErrors ?? {}).map((message) => (
        <p key={message} role="alert" className="font-semibold text-ember-deep">
          {message}
        </p>
      ))}
      {error?.code === "changed_elsewhere" && (
        <button type="button" onClick={reload} className="link min-h-11">
          {t("Load the latest version")}
        </button>
      )}
    </div>
  );
}

function FromAccount() {
  useLanguage();
  return (
    <p className="bg-bone px-6 py-7 text-lg lg:px-8">
      {t("This is in your account, so only you can open it here.")}{" "}
      <Link href="/account/" className="link">
        {t("Back to your account")}
      </Link>
    </p>
  );
}

const never = () => () => {};

/** Holding the link proves the visit is yours, so it can join your account. */
function AddToAccount({ token }: { token: string }) {
  useLanguage();
  const guest = useSyncExternalStore(
    never,
    () => storedSession()?.isDemo === false,
    () => false,
  );
  const [added, setAdded] = useState(false);
  const { run, busy, error } = useAction();
  if (!guest) return null;
  return (
    <div className="mt-3">
      <ErrorNote error={error} />
      {!added && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => setAdded(await run(() => claimLink(token)))}
          className="link min-h-11 font-semibold"
        >
          {t("Add this to my account")}
        </button>
      )}
      <p role="status">{added && t("Added to your account.")}</p>
    </div>
  );
}
