"use client";

import type { Identity } from "@/lib/api/locations";
import { CONTROL, describe, Field } from "./controls";

/** Date and number formats a restaurant can use. This does not change its currency. */
const FORMATS: [string, string][] = [
  ["en-GB", "English, United Kingdom"],
  ["en-IE", "English, Ireland"],
  ["fr-FR", "French, France"],
  ["nl-NL", "Dutch, Netherlands"],
  ["de-DE", "German, Germany"],
  ["es-ES", "Spanish, Spain"],
  ["it-IT", "Italian, Italy"],
  ["pt-PT", "Portuguese, Portugal"],
];
const ZONES = Intl.supportedValuesOf("timeZone");

export function readIdentity(data: FormData, fixed?: Partial<Identity>): Identity {
  const value = (name: string) => String(data.get(name) ?? "");
  return {
    name: value("name"),
    city: value("city"),
    // Switched-off fields are missing from the form data.
    currency: fixed?.currency ?? value("currency"),
    timeZone: fixed?.timeZone ?? value("timeZone"),
    locale: value("locale"),
  };
}

export function IdentityFields({
  id,
  value,
  errors,
  locked = false,
}: {
  id: string;
  value: Identity;
  errors: Record<string, string>;
  locked?: boolean;
}) {
  const zones = ZONES.includes(value.timeZone) ? ZONES : [value.timeZone, ...ZONES];
  return (
    <>
      <Field id={`${id}-name`} label="Restaurant name" error={errors.name}>
        <input
          {...describe(`${id}-name`, errors.name)}
          name="name"
          defaultValue={value.name}
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <Field id={`${id}-city`} label="City" error={errors.city}>
        <input
          {...describe(`${id}-city`, errors.city)}
          name="city"
          defaultValue={value.city}
          autoComplete="off"
          className={CONTROL}
        />
      </Field>
      <Field
        id={`${id}-currency`}
        label="Currency"
        help={locked ? "Fixed since the first publication." : "Fixed once you publish."}
        error={errors.currency}
      >
        <select
          {...describe(`${id}-currency`, errors.currency, true)}
          name="currency"
          defaultValue={value.currency}
          disabled={locked}
          className={CONTROL}
        >
          <option value="GBP">Pounds sterling</option>
          <option value="EUR">Euros</option>
        </select>
      </Field>
      <Field
        id={`${id}-zone`}
        label="Time zone"
        help={locked ? "Fixed since the first publication." : "Fixed once you publish."}
        error={errors.timeZone}
      >
        <select
          {...describe(`${id}-zone`, errors.timeZone, true)}
          name="timeZone"
          defaultValue={value.timeZone}
          disabled={locked}
          className={CONTROL}
        >
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-locale`} label="Date and number format" error={errors.locale}>
        <select
          {...describe(`${id}-locale`, errors.locale)}
          name="locale"
          defaultValue={value.locale}
          className={CONTROL}
        >
          {FORMATS.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}
