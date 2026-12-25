"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ErrorNote, useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import {
  addDays,
  formatDate,
  guestCount,
  localAt,
  localToday,
} from "@/features/reservations/request";
import {
  acceptOffer,
  type Booking,
  cancelBooking,
  findNewTimes,
  leaveWaitlist,
  moveBooking,
  openBooking,
  openWaitlist,
  type ReservationStatus,
  type Wait,
} from "@/lib/api/bookings";
import { BACKEND_READY } from "@/lib/api/client";
import { type GuestLink, keepLink, linkAddress, readLink, watchLink } from "@/lib/guest-links";
import { NO_TIMES, TimeChoice } from "./time-choice";

/** The page behind a private link. It never asks for a reference number, which could be guessed. */
export function ManageBooking() {
  const link = useSyncExternalStore(watchLink, readLink, () => undefined);
  if (link === undefined) {
    return (
      <>
        <h1 className="type-title">Manage a booking</h1>
        <p role="status" className="mt-5 text-lg">
          Reading your link
        </p>
      </>
    );
  }
  if (!link || !BACKEND_READY) return <NoLink />;
  return link.kind === "booking" ? (
    <BookingLink key={link.token} link={link} />
  ) : (
    <WaitLink key={link.token} link={link} />
  );
}

function NoLink({ closed = false }: { closed?: boolean }) {
  return (
    <>
      <h1 className="type-title">Manage a booking</h1>
      <p className="mt-6 max-w-[60ch] border-l-3 border-ember pl-4 text-lg">
        {!BACKEND_READY
          ? "Bookings are not connected in this copy of the site, so there is nothing to manage."
          : closed
            ? "This link does not open a booking. It may be incomplete, or it has ended."
            : "Open the private link you were shown after booking."}
      </p>
      <p className="mt-6 max-w-[60ch] text-lg leading-relaxed">
        A reference number alone does not open a booking, because someone else could guess it.
      </p>
      <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-lg">
        <Link href="/reservations/" className="link">
          Reserve a table
        </Link>
        <Link href="/policies/#cancellation" className="link">
          Read the cancellation policy
        </Link>
      </p>
    </>
  );
}

/** Handles loading, a wrong link and an unreachable server for both kinds of link. */
function Opened<T>({
  link,
  open,
  children,
}: {
  link: GuestLink;
  open: (token: string) => Promise<T | null>;
  children: (value: T, reload: () => void) => ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useLoad(`${link.token} ${attempt}`, async () => ({
    value: await open(link.token),
  }));
  const reload = () => setAttempt((current) => current + 1);
  if (error) {
    return (
      <>
        <h1 className="type-title">Manage a booking</h1>
        <div className="mt-6 text-lg">
          <ErrorNote error={error} />
          <button type="button" onClick={reload} className="link mt-3 min-h-11">
            Try again
          </button>
        </div>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <h1 className="type-title">Manage a booking</h1>
        <p role="status" className="mt-5 text-lg">
          Opening your booking
        </p>
      </>
    );
  }
  return data.value ? children(data.value, reload) : <NoLink closed />;
}

const TITLES: Record<ReservationStatus, string> = {
  pending_request: "Your request is with the restaurant",
  held: "Your table is held",
  confirmed: "Your table is booked",
  seated: "Enjoy your evening",
  completed: "Thank you for coming",
  cancelled: "Your booking is cancelled",
  no_show: "You missed this booking",
  expired: "This booking has expired",
};

const when = (instant: string, timeZone: string) => {
  const local = localAt(instant, timeZone);
  return `${formatDate(local.date)}, ${local.time}`;
};

function Facts({ facts }: { facts: readonly (readonly [string, string])[] }) {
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

function PrivateLink({ link }: { link: GuestLink }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const address = linkAddress(link);
  return (
    <section aria-labelledby="private-link" className="bg-bone px-6 py-7 lg:px-8">
      <h2 id="private-link" className="type-heading">
        Keep this link
      </h2>
      <p className="mt-3">
        It is the only way back to this page. Anyone who has it can change or cancel, so do not
        share it. No email is sent.
      </p>
      <label htmlFor="link" className="mt-5 mb-2 block font-semibold">
        Private link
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
          Copy the link
        </button>
        <button type="button" onClick={() => keepLink(null)} className="link min-h-11">
          Forget it in this tab
        </button>
        <p role="status">
          {copied === true && "Copied."}
          {copied === false && "Copying did not work. Select the link above instead."}
        </p>
      </div>
    </section>
  );
}

function BookingLink({ link }: { link: GuestLink }) {
  // A change returns the new booking, so the page does not have to ask for it again.
  const [changed, setChanged] = useState<Booking | null>(null);
  return (
    <Opened link={link} open={openBooking}>
      {(loaded, reload) => {
        const booking = changed && changed.version > loaded.version ? changed : loaded;
        return (
          <BookingView
            key={booking.version}
            booking={booking}
            link={link}
            moved={changed === booking}
            onChange={setChanged}
            reload={reload}
          />
        );
      }}
    </Opened>
  );
}

function BookingView({
  booking,
  link,
  moved,
  onChange,
  reload,
}: {
  booking: Booking;
  link: GuestLink;
  moved: boolean;
  onChange: (booking: Booking) => void;
  reload: () => void;
}) {
  const [panel, setPanel] = useState<"move" | "cancel" | null>(null);
  const open = booking.status === "confirmed" || booking.status === "pending_request";
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
      <div className="min-w-0">
        <h1 className="type-title">{TITLES[booking.status]}</h1>
        <p role="status" className="mt-4 text-lg">
          {moved && booking.status !== "cancelled" && "Your booking has been changed."}
          {!moved &&
            booking.status === "pending_request" &&
            "The restaurant still has to confirm it. The table is kept for you until then."}
        </p>
        <Facts
          facts={[
            ["Reference", booking.reference],
            ["Restaurant", `${booking.restaurant}, ${booking.city}`],
            ["When", `${when(booking.startsAt, booking.timeZone)}, local time`],
            ["Table for", guestCount(booking.guests)],
            ["Name", booking.name],
            ...(booking.note ? [["Note", booking.note] as const] : []),
          ]}
        />
        {open && (
          <p className="mt-5">
            {booking.canChange
              ? `You can change or cancel online until ${when(booking.changeUntil, booking.timeZone)}.`
              : "It is less than 24 hours away, so only the restaurant can change or cancel it."}
          </p>
        )}
        {open && booking.canChange && (
          <>
            <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-lg">
              <button
                type="button"
                aria-expanded={panel === "move"}
                onClick={() => setPanel(panel === "move" ? null : "move")}
                className="link min-h-11 font-semibold"
              >
                Change date, time or guests
              </button>
              <button
                type="button"
                aria-expanded={panel === "cancel"}
                onClick={() => setPanel(panel === "cancel" ? null : "cancel")}
                className="link min-h-11 font-semibold"
              >
                Cancel the booking
              </button>
            </div>
            {panel === "move" && (
              <Move booking={booking} token={link.token} onChange={onChange} reload={reload} />
            )}
            {panel === "cancel" && (
              <Cancel booking={booking} token={link.token} onChange={onChange} reload={reload} />
            )}
          </>
        )}
        {!open && booking.status !== "seated" && (
          <p className="mt-6 text-lg">
            <Link href="/reservations/" className="link">
              Reserve another table
            </Link>
          </p>
        )}
      </div>
      {open && <PrivateLink link={link} />}
    </div>
  );
}

interface ChangeProps {
  booking: Booking;
  token: string;
  onChange: (booking: Booking) => void;
  reload: () => void;
}

function ChangeError({
  error,
  reload,
}: {
  error: ReturnType<typeof useAction>["error"];
  reload: () => void;
}) {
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
          Load the latest version
        </button>
      )}
    </div>
  );
}

function Move({ booking, token, onChange, reload }: ChangeProps) {
  const [now] = useState(() => new Date());
  const today = localToday(booking.timeZone, now);
  const [date, setDate] = useState(localAt(booking.startsAt, booking.timeZone).date);
  const [guests, setGuests] = useState(booking.guests);
  const [chosen, setChosen] = useState<string | null>(null);
  const { run, busy, error } = useAction();
  const key = `${date} ${guests}`;
  const times = useLoad(`${key} ${error?.code ?? ""}`, async () =>
    date ? { key, ...(await findNewTimes(token, date, guests)) } : null,
  );
  // Until the new reply arrives, the old one belongs to another date or party size.
  const offer = times.data?.key === key ? times.data : null;
  const picked = offer?.times.find((time) => time.startsAt === chosen && time.available);
  return (
    <form
      aria-label="Change the booking"
      className="mt-6 grid gap-6 border-t border-stone pt-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!picked) return;
        void run(async () =>
          onChange(await moveBooking(token, booking.version, picked.startsAt, guests)),
        );
      }}
    >
      <p>Your current table stays yours until the change goes through.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="new-guests" className="mb-2 block font-semibold">
            Guests
          </label>
          <select
            id="new-guests"
            value={guests}
            onChange={(event) => setGuests(Number(event.target.value))}
            className="field"
          >
            {Array.from(
              { length: Math.max(booking.maxGuests, booking.guests) },
              (_, i) => i + 1,
            ).map((count) => (
              <option key={count} value={count}>
                {guestCount(count)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="new-date" className="mb-2 block font-semibold">
            Date
          </label>
          <input
            id="new-date"
            type="date"
            value={date}
            min={today}
            max={addDays(today, booking.windowDays)}
            onChange={(event) => setDate(event.target.value)}
            className="field"
          />
        </div>
      </div>
      <div aria-live="polite">
        {times.error && <ChangeError error={times.error} reload={reload} />}
        {!times.error && offer?.reason && <p>{NO_TIMES[offer.reason]}</p>}
      </div>
      {!times.error && offer && offer.times.length > 0 && (
        <TimeChoice
          times={offer.times}
          value={picked?.startsAt ?? null}
          onChange={setChosen}
          legend="New start time"
        />
      )}
      <ChangeError error={error} reload={reload} />
      <button
        type="submit"
        disabled={busy || !picked}
        className="button-ember sm:justify-self-start"
      >
        {busy ? "Changing" : picked ? `Change to ${picked.label}` : "Choose a new time"}
      </button>
    </form>
  );
}

function Cancel({ booking, token, onChange, reload }: ChangeProps) {
  const { run, busy, error } = useAction();
  return (
    <div className="mt-6 grid justify-items-start gap-4 border-t border-stone pt-6">
      <p className="text-lg">This frees your table at once, and it cannot be undone here.</p>
      <ChangeError error={error} reload={reload} />
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(async () => onChange(await cancelBooking(token, booking.version)))}
        className="button-ember"
      >
        {busy ? "Cancelling" : "Yes, cancel my booking"}
      </button>
    </div>
  );
}

const WAIT_TITLES: Record<Wait["status"], string> = {
  waiting: "You are on the waitlist",
  offered: "A table is free for you",
  booked: "Your table is booked",
  closed: "This waitlist place has ended",
};

function WaitLink({ link }: { link: GuestLink }) {
  return (
    <Opened link={link} open={openWaitlist}>
      {(wait, reload) => <WaitView wait={wait} link={link} reload={reload} />}
    </Opened>
  );
}

function WaitView({ wait, link, reload }: { wait: Wait; link: GuestLink; reload: () => void }) {
  const { run, busy, error } = useAction();
  const waiting = wait.status === "waiting" || wait.status === "offered";
  const time = (instant: string) => localAt(instant, wait.timeZone).time;
  const accept = () =>
    run(async () => {
      const booking = await acceptOffer(link.token);
      keepLink({ kind: "booking", token: booking.token ?? "" });
    });
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
      <div className="min-w-0">
        <h1 className="type-title">{WAIT_TITLES[wait.status]}</h1>
        <p role="status" className="mt-4 text-lg">
          {wait.status === "waiting" &&
            "This is not a booking. No message is sent, so open this page again to see if the restaurant offers you a table."}
          {wait.status === "offered" &&
            wait.offeredStart &&
            wait.offerExpiresAt &&
            `The restaurant offers you ${time(wait.offeredStart)}. Accept before ${when(wait.offerExpiresAt, wait.timeZone)}. The table is not kept for you until you accept.`}
        </p>
        <Facts
          facts={[
            ["Restaurant", `${wait.restaurant}, ${wait.city}`],
            ["Date", formatDate(wait.date)],
            ["Start", `${time(wait.earliest)} to ${time(wait.latest)}, local time`],
            ["Table for", guestCount(wait.guests)],
          ]}
        />
        <div className="mt-6 grid justify-items-start gap-3">
          <ChangeError error={error} reload={reload} />
          {(wait.status === "offered" || wait.status === "booked") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void accept()}
              className="button-ember"
            >
              {wait.status === "booked"
                ? "Open the booking"
                : `Accept ${wait.offeredStart ? time(wait.offeredStart) : ""}`}
            </button>
          )}
          {waiting && (
            <div className="flex flex-wrap gap-x-8">
              <button type="button" onClick={reload} className="link min-h-11 text-lg">
                Check again
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await leaveWaitlist(link.token);
                    reload();
                  })
                }
                className="link min-h-11 text-lg"
              >
                Leave the waitlist
              </button>
            </div>
          )}
          {wait.status === "closed" && (
            <Link href="/reservations/" className="link text-lg">
              Look for a table
            </Link>
          )}
        </div>
      </div>
      {waiting && <PrivateLink link={link} />}
    </div>
  );
}
