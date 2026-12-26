"use client";

import Link from "next/link";
import { useState } from "react";
import { fieldProps, GuestField } from "@/components/booking/guest-fields";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { guestCount } from "@/features/reservations/request";
import { deleteAccount, getPreferences, savePreferences } from "@/lib/api/orders";
import { usePublicLocations } from "@/lib/api/public";
import { signOut } from "@/lib/api/session";
import { updateProfile } from "@/lib/api/staff";
import { t } from "@/lib/words";

/** The name and the optional habits that make booking quicker. */
export function Details({ name }: { name: string }) {
  useLanguage();
  const [saves, setSaves] = useState(0);
  const { data, error: loadError } = useLoad(`${saves}`, getPreferences);
  const { locations } = usePublicLocations();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const usual = locations.find((item) => item.id && item.id === data?.locationId);
  return (
    <section aria-labelledby="details">
      <h2 id="details" className="type-heading">
        {t("Your details")}
      </h2>
      <p className="mt-3 max-w-[58ch]">
        {t(
          "You can use these to fill in a booking or an order. Leave out anything you do not want kept, and private health details.",
        )}
      </p>
      <ErrorNote error={loadError} />
      {!data && !loadError && <p role="status">{t("Loading your details")}</p>}
      {data && (
        <form
          noValidate
          className="mt-6 grid max-w-[40rem] gap-6 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const done = await run(async () => {
              await updateProfile(String(form.get("name")));
              await savePreferences({
                locationId: String(form.get("favourite")) || null,
                guests: Number(form.get("party")) || null,
                note: String(form.get("habit")).trim() || null,
              });
            });
            if (done) setSaves((current) => current + 1);
          }}
        >
          <GuestField id="name" label={t("Name")} error={errors.displayName} wide>
            <input
              {...fieldProps("name", errors.displayName)}
              defaultValue={name}
              autoComplete="name"
              maxLength={80}
            />
          </GuestField>
          <GuestField id="favourite" label={t("Usual restaurant")} error={errors.location}>
            <select
              {...fieldProps("favourite", errors.location)}
              key={`${usual?.slug}`}
              defaultValue={usual?.id ?? ""}
            >
              <option value="">{t("None")}</option>
              {locations
                .filter((item) => item.id)
                .map((item) => (
                  <option key={item.slug} value={item.id}>
                    {t(item.city)}, {item.name}
                  </option>
                ))}
            </select>
          </GuestField>
          <GuestField id="party" label={t("Usual party")} error={errors.guests}>
            <select {...fieldProps("party", errors.guests)} defaultValue={data.guests ?? ""}>
              <option value="">{t("No usual size")}</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((count) => (
                <option key={count} value={count}>
                  {guestCount(count)}
                </option>
              ))}
            </select>
          </GuestField>
          <GuestField
            id="habit"
            label={t("Note for bookings")}
            help={t("Such as a quiet table or a high chair.")}
            error={errors.note}
            wide
          >
            <input
              {...fieldProps("habit", errors.note, true)}
              defaultValue={data.note ?? ""}
              maxLength={200}
            />
          </GuestField>
          <div className="grid gap-3 sm:col-span-2">
            <ErrorNote error={error?.code === "invalid" ? null : error} />
            <button type="submit" disabled={busy} className="button-ember justify-self-start">
              {t("Save your details")}
            </button>
            <p role="status">{saves > 0 && !error && !busy && t("Saved.")}</p>
            {usual && (
              <Link
                href={`/reservations/?location=${usual.slug}&guests=${data.guests ?? 2}&change=1`}
                className="link justify-self-start text-lg"
              >
                {t("Book your usual table in {city}", { city: t(usual.city) })}
              </Link>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

export function DeleteAccount() {
  useLanguage();
  const [asking, setAsking] = useState(false);
  const { run, busy, error } = useAction();
  return (
    <section aria-labelledby="delete" className="border-t border-stone pt-8">
      <h2 id="delete" className="type-dish">
        {t("Delete your account")}
      </h2>
      <p className="mt-2 max-w-[58ch]">
        {t(
          "This removes your sign-in, your saved details, and your name and contact details on earlier visits. It cannot be undone.",
        )}
      </p>
      <div className="mt-3 grid justify-items-start gap-3">
        <ErrorNote error={error} />
        {asking ? (
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              disabled={busy}
              className="button-ember"
              onClick={() =>
                void run(async () => {
                  await deleteAccount();
                  // The server has already ended the session, so only this browser is left.
                  await signOut().catch(() => {});
                })
              }
            >
              {busy ? t("Deleting") : t("Yes, delete my account")}
            </button>
            <button type="button" onClick={() => setAsking(false)} className="link min-h-11">
              {t("Keep it")}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="link min-h-11 font-semibold"
          >
            {t("Delete my account")}
          </button>
        )}
      </div>
    </section>
  );
}
