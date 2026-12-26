"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/components/shared/language";
import { useAction } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import { useTick } from "@/components/shared/use-tick";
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
import { checkBooking, payBooking } from "@/lib/api/payments";
import { type GuestLink, keepLink, readLink, watchLink } from "@/lib/guest-links";
import { formatMinor } from "@/lib/money";
import { msg, t } from "@/lib/words";
import { PayButton, PaymentList, WaitingForAnswer } from "./payment-parts";
import { ChangeError, Facts, Opened, PrivateLink } from "./private-link";
import { NO_TIMES, TimeChoice } from "./time-choice";

/** The page behind a private link. It never asks for a reference number, which could be guessed. */
export function ManageBooking() {
  useLanguage();
  const link = useSyncExternalStore(watchLink, readLink, () => undefined);
  if (link === undefined) {
    return (
      <>
        <h1 className="type-title">{t("Manage a booking")}</h1>
        <p role="status" className="mt-5 text-lg">
          {t("Reading your link")}
        </p>
      </>
    );
  }
  if (!link || link.kind === "order" || !BACKEND_READY) return <NoLink />;
  return link.kind === "booking" ? (
    <BookingLink key={link.token} link={link} />
  ) : (
    <WaitLink key={link.token} link={link} />
  );
}

function NoLink({ closed = false }: { closed?: boolean }) {
  useLanguage();
  return (
    <>
      <h1 className="type-title">{t("Manage a booking")}</h1>
      <p className="mt-6 max-w-[60ch] border-l-3 border-ember pl-4 text-lg">
        {!BACKEND_READY
          ? t("Bookings are not connected in this copy of the site, so there is nothing to manage.")
          : closed
            ? t("This link does not open a booking. It may be incomplete, or it has ended.")
            : t("Open the private link you were shown after booking.")}
      </p>
      <p className="mt-6 max-w-[60ch] text-lg leading-relaxed">
        {t(
          "A reference number alone does not open a booking, because someone else could guess it.",
        )}
      </p>
      <p className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-lg">
        <Link href="/reservations/" className="link">
          {t("Reserve a table")}
        </Link>
        <Link href="/policies/#cancellation" className="link">
          {t("Read the cancellation policy")}
        </Link>
      </p>
    </>
  );
}

const TITLES: Record<ReservationStatus, string> = {
  pending_request: msg("Your request is with the restaurant"),
  held: msg("Your table is held"),
  confirmed: msg("Your table is booked"),
  seated: msg("Enjoy your evening"),
  completed: msg("Thank you for coming"),
  cancelled: msg("Your booking is cancelled"),
  no_show: msg("You missed this booking"),
  expired: msg("This booking has expired"),
};

const when = (instant: string, timeZone: string) => {
  const local = localAt(instant, timeZone);
  return `${formatDate(local.date)}, ${local.time}`;
};

function BookingLink({ link }: { link: GuestLink }) {
  useLanguage();
  // A change returns the new booking, so the page does not have to ask for it again.
  const [changed, setChanged] = useState<{ booking: Booking; moved: boolean } | null>(null);
  return (
    <Opened link={link} title={t("Manage a booking")} closed={<NoLink closed />} open={openBooking}>
      {(loaded, reload) => {
        const newer = changed && changed.booking.version >= loaded.version ? changed : null;
        const booking = newer?.booking ?? loaded;
        return (
          <BookingView
            key={booking.version}
            booking={booking}
            link={link}
            moved={newer?.moved ?? false}
            onChange={(next) => setChanged({ booking: next, moved: true })}
            onPaid={(next) => setChanged({ booking: next, moved: false })}
            reload={() => {
              setChanged(null);
              reload();
            }}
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
  onPaid,
  reload,
}: {
  booking: Booking;
  link: GuestLink;
  moved: boolean;
  onChange: (booking: Booking) => void;
  onPaid: (booking: Booking) => void;
  reload: () => void;
}) {
  useLanguage();
  const [panel, setPanel] = useState<"move" | "cancel" | null>(null);
  const deposit = booking.payments.some((payment) => payment.status === "paid");
  const open = booking.status === "confirmed" || booking.status === "pending_request";
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
      <div className="min-w-0">
        <h1 className="type-title">{t(TITLES[booking.status])}</h1>
        <p role="status" className="mt-4 text-lg">
          {moved && booking.status !== "cancelled" && t("Your booking has been changed.")}
          {!moved &&
            booking.status === "pending_request" &&
            t("The restaurant still has to confirm it. The table is kept for you until then.")}
          {!moved && booking.status === "confirmed" && deposit && t("Your deposit is paid.")}
        </p>
        {booking.status === "held" && (
          <PayDeposit booking={booking} token={link.token} onPaid={onPaid} />
        )}
        <Facts
          facts={[
            [t("Reference"), booking.reference],
            [t("Restaurant"), `${booking.restaurant}, ${t(booking.city)}`],
            [
              t("When"),
              t("{time}, local time", { time: when(booking.startsAt, booking.timeZone) }),
            ],
            [t("Table for"), guestCount(booking.guests)],
            [t("Name"), booking.name],
            ...(booking.note ? [[t("Note"), booking.note] as const] : []),
          ]}
        />
        {deposit && (
          <section aria-labelledby="deposit" className="mt-8">
            <h2 id="deposit" className="type-heading">
              {t("Deposit")}
            </h2>
            <div className="mt-2">
              <PaymentList payments={booking.payments} currency={booking.currency} />
            </div>
            {open && (
              <p className="mt-3 max-w-[58ch]">
                {t(
                  "It goes towards your bill. If you cancel online, all of it comes back. If you do not come, the restaurant keeps it.",
                )}
              </p>
            )}
          </section>
        )}
        {open && (
          <p className="mt-5">
            {booking.canChange
              ? t("You can change or cancel online until {time}.", {
                  time: when(booking.changeUntil, booking.timeZone),
                })
              : t("It is less than 24 hours away, so only the restaurant can change or cancel it.")}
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
                {t("Change date, time or guests")}
              </button>
              <button
                type="button"
                aria-expanded={panel === "cancel"}
                onClick={() => setPanel(panel === "cancel" ? null : "cancel")}
                className="link min-h-11 font-semibold"
              >
                {t("Cancel the booking")}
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
        {!open && booking.status !== "seated" && booking.status !== "held" && (
          <p className="mt-6 text-lg">
            <Link href="/reservations/" className="link">
              {t("Reserve another table")}
            </Link>
          </p>
        )}
      </div>
      {(open || booking.status === "held") && (
        <PrivateLink link={link} inAccount={booking.inAccount} />
      )}
    </div>
  );
}

/** The table stays free for this guest only until the time runs out. */
function PayDeposit({
  booking,
  token,
  onPaid,
}: {
  booking: Booking;
  token: string;
  onPaid: (booking: Booking) => void;
}) {
  useLanguage();
  const now = useTick();
  const payment = booking.payments.find((item) => ["waiting", "processing"].includes(item.status));
  const check = async () => onPaid(await checkBooking(token));
  if (!payment || !booking.expiresAt) return null;
  const left = Date.parse(booking.expiresAt) - now;
  const until = localAt(booking.expiresAt, booking.timeZone).time;
  if (payment.status === "processing") return <WaitingForAnswer check={check} />;
  if (left <= 0) {
    return (
      <div className="mt-2">
        <p role="alert" className="border-l-3 border-ember pl-4 text-lg">
          {t("The table was held until {until}, and that time is over.", { until })}
        </p>
        <button type="button" onClick={() => void check()} className="link mt-2 min-h-11">
          {t("Load the latest version")}
        </button>
      </div>
    );
  }
  const minutes = Math.ceil(left / 60_000);
  return (
    <div className="mt-2">
      <p className="mb-5 max-w-[58ch] text-lg">
        {t("Pay the deposit before {until} to keep it.", { until })}{" "}
        {minutes === 1 ? t("1 minute is left.") : t("{minutes} minutes are left.", { minutes })}
      </p>
      <PayButton
        amount={formatMinor(payment.amount, booking.currency)}
        declined={payment.declined}
        pay={async (key) => onPaid(await payBooking(token, key))}
      />
    </div>
  );
}

interface ChangeProps {
  booking: Booking;
  token: string;
  onChange: (booking: Booking) => void;
  reload: () => void;
}

function Move({ booking, token, onChange, reload }: ChangeProps) {
  useLanguage();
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
      aria-label={t("Change the booking")}
      className="mt-6 grid gap-6 border-t border-stone pt-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!picked) return;
        void run(async () =>
          onChange(await moveBooking(token, booking.version, picked.startsAt, guests)),
        );
      }}
    >
      <p>{t("Your current table stays yours until the change goes through.")}</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="new-guests" className="mb-2 block font-semibold">
            {t("Guests")}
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
            {t("Date")}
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
        {!times.error && offer?.reason && <p>{t(NO_TIMES[offer.reason] ?? "")}</p>}
      </div>
      {!times.error && offer && offer.times.length > 0 && (
        <TimeChoice
          times={offer.times}
          value={picked?.startsAt ?? null}
          onChange={setChosen}
          legend={t("New start time")}
        />
      )}
      <ChangeError error={error} reload={reload} />
      <button
        type="submit"
        disabled={busy || !picked}
        className="button-ember sm:justify-self-start"
      >
        {busy
          ? t("Changing")
          : picked
            ? t("Change to {label}", { label: picked.label })
            : t("Choose a new time")}
      </button>
    </form>
  );
}

function Cancel({ booking, token, onChange, reload }: ChangeProps) {
  useLanguage();
  const { run, busy, error } = useAction();
  return (
    <div className="mt-6 grid justify-items-start gap-4 border-t border-stone pt-6">
      <p className="text-lg">{t("This frees your table at once, and it cannot be undone here.")}</p>
      <ChangeError error={error} reload={reload} />
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(async () => onChange(await cancelBooking(token, booking.version)))}
        className="button-ember"
      >
        {busy ? t("Cancelling") : t("Yes, cancel my booking")}
      </button>
    </div>
  );
}

const WAIT_TITLES: Record<Wait["status"], string> = {
  waiting: msg("You are on the waitlist"),
  offered: msg("A table is free for you"),
  booked: msg("Your table is booked"),
  closed: msg("This waitlist place has ended"),
};

function WaitLink({ link }: { link: GuestLink }) {
  useLanguage();
  return (
    <Opened
      link={link}
      title={t("Manage a booking")}
      closed={<NoLink closed />}
      open={openWaitlist}
    >
      {(wait, reload) => <WaitView wait={wait} link={link} reload={reload} />}
    </Opened>
  );
}

function WaitView({ wait, link, reload }: { wait: Wait; link: GuestLink; reload: () => void }) {
  useLanguage();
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
        <h1 className="type-title">{t(WAIT_TITLES[wait.status])}</h1>
        <p role="status" className="mt-4 text-lg">
          {wait.status === "waiting" &&
            t(
              "This is not a booking. No message is sent, so open this page again to see if the restaurant offers you a table.",
            )}
          {wait.status === "offered" &&
            wait.offeredStart &&
            wait.offerExpiresAt &&
            t(
              "The restaurant offers you {time}. Accept before {until}. The table is not kept for you until you accept.",
              {
                time: time(wait.offeredStart),
                until: when(wait.offerExpiresAt, wait.timeZone),
              },
            )}
        </p>
        <Facts
          facts={[
            [t("Restaurant"), `${wait.restaurant}, ${t(wait.city)}`],
            [t("Date"), formatDate(wait.date)],
            [
              t("Start"),
              t("{earliest} to {latest}, local time", {
                earliest: time(wait.earliest),
                latest: time(wait.latest),
              }),
            ],
            [t("Table for"), guestCount(wait.guests)],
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
                ? t("Open the booking")
                : t("Accept {time}", {
                    time: wait.offeredStart ? time(wait.offeredStart) : "",
                  })}
            </button>
          )}
          {waiting && (
            <div className="flex flex-wrap gap-x-8">
              <button type="button" onClick={reload} className="link min-h-11 text-lg">
                {t("Check again")}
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
                {t("Leave the waitlist")}
              </button>
            </div>
          )}
          {wait.status === "closed" && (
            <Link href="/reservations/" className="link text-lg">
              {t("Look for a table")}
            </Link>
          )}
        </div>
      </div>
      {waiting && <PrivateLink link={link} />}
    </div>
  );
}
