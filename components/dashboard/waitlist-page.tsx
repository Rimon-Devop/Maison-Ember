"use client";

import { useState } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { formatDate, guestCount, localAt } from "@/features/reservations/request";
import {
  closeWaitlistEntry,
  findStaffTimes,
  listWaitlist,
  offerTable,
  type Waiting,
} from "@/lib/api/staff-bookings";
import { ContactLines } from "./booking-detail";
import { CONTROL, describe, Field, QuietButton } from "./controls";
import { useTick } from "@/components/shared/use-tick";
import { can, NotForRole, useWorkspace } from "./workspace";

export function WaitlistPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "reservations.write")) {
    return <NotForRole title="Waitlist" who="Your role does not include the waitlist." />;
  }
  return <Waitlist key={branch.location_id} />;
}

function Waitlist() {
  const { branch, version } = useWorkspace();
  const tick = useTick();
  const { data, error } = useLoad(`${branch.location_id} ${version} ${tick}`, () =>
    listWaitlist(branch.location_id),
  );
  const active = data?.filter((entry) => ["waiting", "offered"].includes(entry.status)) ?? [];
  const done = data?.filter((entry) => !active.includes(entry)) ?? [];
  return (
    <>
      <h1 className="text-2xl font-bold">Waitlist, {branch.city}</h1>
      <p className="mt-2 max-w-[65ch]">
        An offer does not keep a table. When the guest accepts, the system looks for a free table
        again. No message is sent, so the guest sees the offer on their private page.
      </p>
      <div className="mt-5 grid gap-5">
        <ErrorNote error={error} />
        {!data && !error && <p role="status">Loading the waitlist</p>}
        {data && active.length === 0 && <p>Nobody is waiting.</p>}
        {active.length > 0 && (
          <ul aria-label="Waiting guests" className="border border-hairline bg-white">
            {active.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <section aria-labelledby="done">
            <h2 id="done" className="text-lg font-semibold">
              Ended
            </h2>
            <ul className="mt-2 border border-hairline bg-white">
              {done.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap justify-between gap-x-6 border-b border-hairline px-4 py-2.5 last:border-0 md:px-5"
                >
                  <span>
                    {entry.contact.name}, {guestCount(entry.guests)}, {formatDate(entry.date)}
                  </span>
                  <span>{entry.status === "booked" ? "Booked" : "Closed"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function Entry({ entry }: { entry: Waiting }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const [offering, setOffering] = useState(false);
  const time = (instant: string) => localAt(instant, branch.time_zone).time;
  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-hairline px-4 py-4 last:border-0 md:px-5 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold break-words">{entry.contact.name}</h2>
        <p>
          {guestCount(entry.guests)}, {formatDate(entry.date)}, start between {time(entry.earliest)}{" "}
          and {time(entry.latest)}
        </p>
        <ContactLines contact={entry.contact} />
        <p role="status" className="mt-1 font-semibold">
          {entry.status === "offered" &&
            entry.offeredStart &&
            entry.offerExpiresAt &&
            `Offered ${time(entry.offeredStart)}, open until ${time(entry.offerExpiresAt)}`}
          {entry.offerEnded && "The last offer ended without an answer"}
        </p>
      </div>
      <div className="grid content-start gap-3">
        <ErrorNote error={error} />
        <div className="flex flex-wrap gap-2.5">
          <QuietButton
            aria-expanded={offering}
            disabled={busy}
            onClick={() => setOffering((current) => !current)}
          >
            {entry.status === "offered" ? "Change the offer" : "Offer a table"}
          </QuietButton>
          <button
            type="button"
            disabled={busy}
            aria-label={`Remove ${entry.contact.name} from the list`}
            onClick={() => void run(() => change(() => closeWaitlistEntry(entry)))}
            className="link min-h-11 px-2"
          >
            Remove
          </button>
        </div>
        {offering && <Offer key={entry.version} entry={entry} onDone={() => setOffering(false)} />}
      </div>
    </li>
  );
}

function Offer({ entry, onDone }: { entry: Waiting; onDone: () => void }) {
  const { branch, change } = useWorkspace();
  const { run, busy, error } = useAction();
  const errors = error?.fieldErrors ?? {};
  const { data, error: loadError } = useLoad(`${entry.id} ${error?.code}`, () =>
    findStaffTimes(branch.location_id, entry.date, entry.guests),
  );
  const free = data?.times.filter(
    (slot) =>
      slot.available &&
      Date.parse(slot.startsAt) >= Date.parse(entry.earliest) &&
      Date.parse(slot.startsAt) <= Date.parse(entry.latest),
  );
  if (loadError) return <ErrorNote error={loadError} />;
  if (!free) return <p role="status">Looking for free tables</p>;
  if (free.length === 0) {
    return <p role="status">No table is free in that time yet. Free one first, then try again.</p>;
  }
  return (
    <form
      noValidate
      aria-label={`Offer ${entry.contact.name} a table`}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(() =>
          change(() => offerTable(entry, String(form.get("time")), Number(form.get("minutes")))),
        ).then((done) => done && onDone());
      }}
    >
      <Field id={`time-${entry.id}`} label="Free times" error={errors.time}>
        <select {...describe(`time-${entry.id}`, errors.time)} name="time" className={CONTROL}>
          {free.map((slot) => (
            <option key={slot.startsAt} value={slot.startsAt}>
              {slot.label}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`minutes-${entry.id}`} label="Minutes to answer" error={errors.minutes}>
        <input
          {...describe(`minutes-${entry.id}`, errors.minutes)}
          name="minutes"
          type="number"
          min={10}
          max={240}
          defaultValue={30}
          className={CONTROL}
        />
      </Field>
      <ErrorNote error={error?.code === "invalid" ? null : error} />
      <QuietButton type="submit" disabled={busy}>
        Make the offer
      </QuietButton>
    </form>
  );
}
