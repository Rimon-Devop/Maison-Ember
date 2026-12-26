"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useLanguage } from "@/components/shared/language";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { joinWaitlist, type Time } from "@/lib/api/bookings";
import { keepLink } from "@/lib/guest-links";
import { t } from "@/lib/words";
import {
  ContactFields,
  fieldProps,
  useFocusProblem,
  GuestField,
  readContact,
} from "./guest-fields";

export function WaitlistForm({
  locationId,
  date,
  guests,
  times,
}: {
  locationId: string;
  date: string;
  guests: number;
  times: readonly Time[];
}) {
  useLanguage();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const { run, busy, error } = useAction();
  useFocusProblem(form, error);
  const [earliest, setEarliest] = useState(times[0]?.startsAt ?? "");
  const errors = error?.fieldErrors ?? {};
  return (
    <section aria-labelledby="waitlist" className="mt-10 border-t border-stone pt-8">
      <h2 id="waitlist" className="type-heading">
        {t("Join the waitlist")}
      </h2>
      <p className="mt-3 max-w-[56ch]">
        {t(
          "If a table comes free, the restaurant can offer it to you. A place on the list is not a booking.",
        )}
      </p>
      <form
        ref={form}
        noValidate
        aria-labelledby="waitlist"
        className="mt-6 grid gap-5 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const done = await run(async () => {
            const wait = await joinWaitlist(
              { locationId, date, guests, earliest, latest: String(data.get("latest")) },
              readContact(data),
            );
            keepLink({ kind: "wait", token: wait.token ?? "" });
          });
          if (done) router.push("/manage-booking/");
        }}
      >
        <GuestField id="earliest" label={t("Earliest start")} error={errors.window}>
          <select
            {...fieldProps("earliest", errors.window)}
            value={earliest}
            onChange={(event) => setEarliest(event.target.value)}
          >
            {times.map((time) => (
              <option key={time.startsAt} value={time.startsAt}>
                {time.label}
              </option>
            ))}
          </select>
        </GuestField>
        <GuestField id="latest" label={t("Latest start")}>
          <select {...fieldProps("latest")} key={earliest} defaultValue={times.at(-1)?.startsAt}>
            {times
              .filter((time) => time.startsAt >= earliest)
              .map((time) => (
                <option key={time.startsAt} value={time.startsAt}>
                  {time.label}
                </option>
              ))}
          </select>
        </GuestField>
        <ContactFields errors={errors} keptFor={t("until 7 days after this date")} />
        <div className="grid justify-items-start gap-4 sm:col-span-2">
          <ErrorNote error={error?.code === "invalid" ? null : error} />
          <button type="submit" disabled={busy} className="button-ember">
            {busy ? t("Joining") : t("Join the waitlist")}
          </button>
        </div>
      </form>
    </section>
  );
}
