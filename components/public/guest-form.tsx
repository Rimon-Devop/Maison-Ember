"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useFocusProblem } from "@/components/booking/guest-fields";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { BACKEND_READY } from "@/lib/api/client";
import { t } from "@/lib/words";

/** A form that sends one message to the restaurant and says plainly what happened. */
export function GuestForm({
  title,
  action,
  done,
  ready,
  onSend,
  children,
}: {
  title: string;
  action: string;
  done: string;
  /** False until the live restaurants are known. */
  ready: boolean;
  onSend: (form: FormData) => Promise<unknown>;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  useLanguage();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const { run, busy, error } = useAction();
  useFocusProblem(form, error);
  const [sent, setSent] = useState(false);
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="type-heading">
        {title}
      </h2>
      {!BACKEND_READY && (
        <p id={`${id}-notice`} className="mt-5 border-l-3 border-ember pl-4 text-lg">
          {t(
            "This form is switched off, because this copy of the site is not connected to a restaurant system.",
          )}
        </p>
      )}
      <div role="status">
        {sent && (
          <>
            <p className="mt-6 text-lg leading-relaxed">{done}</p>
            <button
              type="button"
              onClick={() => setSent(false)}
              className="link mt-3 min-h-11 text-lg"
            >
              {t("Send another")}
            </button>
          </>
        )}
      </div>
      {!sent && (
        <form
          ref={form}
          noValidate
          aria-labelledby={id}
          aria-describedby={BACKEND_READY ? undefined : `${id}-notice`}
          className="mt-8"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            if (await run(() => onSend(data))) setSent(true);
          }}
        >
          <fieldset disabled={!BACKEND_READY} className="grid gap-5 sm:grid-cols-2">
            <legend className="sr-only">{title}</legend>
            {children(error?.fieldErrors ?? {})}
            <div className="grid justify-items-start gap-4 sm:col-span-2">
              <ErrorNote error={error?.code === "invalid" ? null : error} />
              <button type="submit" disabled={busy || !ready} className="button-ember">
                {busy ? t("Sending") : action}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
