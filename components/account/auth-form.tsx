"use client";

import { useId, useState, type FormEvent } from "react";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { t } from "@/lib/words";

interface Values {
  email: string;
  password: string;
  code: string;
}

/** Email and password form. The browser checks format; the server decides everything else. */
export function AuthForm({
  title,
  action,
  password,
  email = true,
  code = false,
  onSubmit,
  done,
}: {
  title: string;
  action: string;
  password?: "current" | "new";
  email?: boolean;
  /** Asks for a code from an authenticator app as well. */
  code?: boolean;
  onSubmit: (values: Values) => Promise<unknown>;
  /** Replaces the form after the server confirms. */
  done?: string;
}) {
  useLanguage();
  const id = useId();
  const { run, busy, error } = useAction();
  const [finished, setFinished] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = {
      email: String(data.get("email") ?? "").trim(),
      password: String(data.get("password") ?? ""),
      code: String(data.get("code") ?? ""),
    };
    if (await run(() => onSubmit(values))) setFinished(true);
  }

  return (
    <section aria-labelledby={id} className="max-w-[34rem]">
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      <div role="status">
        {finished && done && <p className="mt-6 text-lg leading-relaxed">{done}</p>}
      </div>
      {!(finished && done) && (
        <form onSubmit={submit} aria-labelledby={id} className="mt-7 grid gap-5">
          {email && (
            <label className="block">
              <span className="mb-2 block font-semibold">{t("Email")}</span>
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                className="field"
              />
            </label>
          )}
          {password && (
            <div>
              <label htmlFor={`${id}-password`} className="mb-2 block font-semibold">
                {password === "new" ? t("New password") : t("Password")}
              </label>
              <input
                id={`${id}-password`}
                name="password"
                type="password"
                autoComplete={`${password}-password`}
                aria-describedby={password === "new" ? `${id}-help` : undefined}
                required
                minLength={password === "new" ? 12 : undefined}
                // Longer passwords are cut off by the server's hash.
                maxLength={72}
                className="field"
              />
              {password === "new" && (
                <p id={`${id}-help`} className="mt-2 text-stone">
                  {t("At least 12 characters. Do not reuse a password from another site.")}
                </p>
              )}
            </div>
          )}
          {code && (
            <label className="block">
              <span className="mb-2 block font-semibold">{t("Six-digit code from your app")}</span>
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                className="field"
              />
            </label>
          )}
          <ErrorNote error={error} />
          <button type="submit" disabled={busy} className="button-ember justify-self-start">
            {busy ? t("Please wait") : action}
          </button>
        </form>
      )}
    </section>
  );
}
