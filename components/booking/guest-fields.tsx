"use client";

import { type ReactNode, type RefObject, useEffect } from "react";
import { useLanguage } from "@/components/shared/language";
import type { Contact } from "@/lib/api/bookings";
import { fromServer, t } from "@/lib/words";

/** Fields shared by the forms that guests fill in. */

export function GuestField({
  id,
  label,
  help,
  error,
  wide,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
      <label htmlFor={id} className="mb-2 block font-semibold">
        {label}
      </label>
      {children}
      {help && (
        <p id={`${id}-help`} className="mt-2 text-ink-soft">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-2 font-semibold text-ember-deep">
          {fromServer(error)}
        </p>
      )}
    </div>
  );
}

export const fieldProps = (id: string, error?: string, help = false) => ({
  id,
  name: id,
  className: "field",
  "aria-invalid": error ? true : undefined,
  "aria-describedby":
    [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
});

export function ContactFields({
  errors,
  value,
  email = true,
  phone = true,
  keptFor,
  children,
}: {
  errors: Record<string, string>;
  value?: Contact;
  email?: boolean;
  phone?: boolean;
  /** How long the details stay, such as "until 30 days after your visit". */
  keptFor: string;
  /** Further fields, placed before the consent. */
  children?: ReactNode;
}) {
  useLanguage();
  return (
    <>
      <GuestField id="name" label={t("Name")} error={errors.name}>
        <input
          {...fieldProps("name", errors.name)}
          maxLength={80}
          autoComplete="off"
          defaultValue={value?.name}
        />
      </GuestField>
      {email && (
        <GuestField id="email" label={t("Email")} error={errors.email}>
          <input
            {...fieldProps("email", errors.email)}
            type="email"
            maxLength={254}
            autoComplete="off"
            placeholder={t("name@example.com")}
            defaultValue={value?.email}
          />
        </GuestField>
      )}
      {phone && (
        <GuestField id="phone" label={t("Phone, optional")} error={errors.phone}>
          <input
            {...fieldProps("phone", errors.phone)}
            type="tel"
            maxLength={30}
            autoComplete="off"
            defaultValue={value?.phone}
          />
        </GuestField>
      )}
      {children}
      <div className="sm:col-span-2">
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="agreed"
            defaultChecked={value?.agreed}
            aria-invalid={errors.agreed ? true : undefined}
            aria-describedby={errors.agreed ? "agreed-error" : undefined}
            className="mt-1 size-5 shrink-0 accent-charcoal"
          />
          <span>
            {t(
              "These details are invented, and they may be stored {keptFor}. This restaurant is fictional and contacts nobody.",
              { keptFor },
            )}
          </span>
        </label>
        {errors.agreed && (
          <p id="agreed-error" className="mt-2 font-semibold text-ember-deep">
            {fromServer(errors.agreed)}
          </p>
        )}
      </div>
    </>
  );
}

export const readContact = (form: FormData): Contact => ({
  name: String(form.get("name") ?? "").trim(),
  email: String(form.get("email") ?? "").trim(),
  phone: String(form.get("phone") ?? "").trim(),
  agreed: form.get("agreed") === "on",
});

/** After a refused form is on screen, moves to the first field with a problem. */
export function useFocusProblem(form: RefObject<HTMLFormElement | null>, problems: unknown): void {
  useEffect(() => {
    if (problems) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [form, problems]);
}
