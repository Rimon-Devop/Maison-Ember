"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorNote } from "@/components/shared/use-action";
import { useLoad } from "@/components/shared/use-load";
import {
  addDays,
  formatDate,
  guestCount,
  localAt,
  localToday,
} from "@/features/reservations/request";
import { type Diary, type Floor, getFloor, listReservations } from "@/lib/api/staff-bookings";
import { BookingDrawer } from "./booking-detail";
import { BookingForm } from "./booking-form";
import { countDay, isOpen, plural } from "./booking-words";
import { CONTROL, QuietButton } from "./controls";
import { Drawer } from "./drawer";
import { BookingRow, TableTimeline } from "./table-timeline";
import { useTick } from "@/components/shared/use-tick";
import { can, NotForRole, useWorkspace } from "./workspace";

export function ReservationsPage() {
  const { branch } = useWorkspace();
  if (!can(branch, "floor.read")) {
    return <NotForRole title="Reservations" who="Your role does not include reservations." />;
  }
  return <Reservations key={branch.location_id} />;
}

/** Monday of the week that holds this date. */
const weekStart = (date: string) =>
  addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

function Reservations() {
  const { branch, version } = useWorkspace();
  const now = useTick();
  const today = localToday(branch.time_zone, new Date(now));
  const [date, setDate] = useState(today);
  const [view, setView] = useState<"day" | "week">("day");
  const [open, setOpen] = useState<{ booking: string } | "add" | "walk-in" | null>(null);
  const from = view === "day" ? date : weekStart(date);
  const days = view === "day" ? 1 : 7;
  const { data, error } = useLoad(`${from} ${days} ${version} ${now}`, async () => {
    const [diary, floor] = await Promise.all([
      listReservations(branch.location_id, from, days),
      getFloor(branch.location_id, null),
    ]);
    return { from, days, diary, floor };
  });
  // The last reply can belong to another day while a new one loads.
  const shown = data?.from === from && data.days === days ? data : null;
  const edits = can(branch, "reservations.write");
  const openBooking = edits ? (booking: string) => setOpen({ booking }) : undefined;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Reservations, {branch.city}</h1>
        {edits && (
          <div className="flex flex-wrap gap-2.5">
            <QuietButton onClick={() => setOpen("walk-in")}>Seat a walk-in</QuietButton>
            <QuietButton onClick={() => setOpen("add")}>Add a booking</QuietButton>
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <label htmlFor="day" className="mb-1.5 block font-semibold">
            Date
          </label>
          <input
            id="day"
            type="date"
            value={date}
            onChange={(event) => event.target.value && setDate(event.target.value)}
            className={CONTROL}
          />
        </div>
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => setDate(addDays(date, -days))}
            className="link min-h-11"
          >
            {view === "day" ? "Day before" : "Week before"}
          </button>
          <button type="button" onClick={() => setDate(today)} className="link min-h-11">
            Today
          </button>
          <button
            type="button"
            onClick={() => setDate(addDays(date, days))}
            className="link min-h-11"
          >
            {view === "day" ? "Day after" : "Week after"}
          </button>
        </div>
        <div role="group" aria-label="Show" className="flex gap-1">
          {(["day", "week"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className="min-h-11 px-3 capitalize underline-offset-6 hover:underline aria-pressed:font-semibold aria-pressed:underline"
            >
              {option}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5">
        <ErrorNote error={error} />
        {!shown && !error && <p role="status">Loading the reservations</p>}
        {shown && view === "day" && (
          <Day date={date} diary={shown.diary} floor={shown.floor} now={now} onOpen={openBooking} />
        )}
        {shown && view === "week" && (
          <Week
            from={from}
            diary={shown.diary}
            onOpen={openBooking}
            onDay={(day) => {
              setDate(day);
              setView("day");
            }}
          />
        )}
      </div>
      {(open === "add" || open === "walk-in") && (
        <Drawer
          title={open === "add" ? "Add a booking" : "Seat a walk-in"}
          onClose={() => setOpen(null)}
        >
          <BookingForm
            kind={open}
            date={open === "add" ? date : today}
            onDone={(booking) => {
              if (open === "add") setOpen({ booking });
              else setOpen(null);
            }}
          />
        </Drawer>
      )}
      {open !== null && typeof open === "object" && (
        <BookingDrawer key={open.booking} id={open.booking} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Day({
  date,
  diary,
  floor,
  now,
  onOpen,
}: {
  date: string;
  diary: Diary;
  floor: Floor;
  now: number;
  onOpen?: (id: string) => void;
}) {
  const { branch } = useWorkspace();
  const totals = countDay(diary.reservations);
  const current = diary.reservations.filter(
    (booking) => isOpen(booking) || booking.status === "completed",
  );
  const over = diary.reservations.filter((booking) => !current.includes(booking));
  const clock = (instant: string) => localAt(instant, branch.time_zone).time;
  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-lg font-semibold">{formatDate(date)}</h2>
        <p>
          {diary.services.length > 0
            ? `Open ${diary.services.map((item) => `${clock(item.startsAt)} to ${clock(item.endsAt)}`).join(" and ")}. `
            : "No service on this day. "}
          {totals.bookings > 0 &&
            `${plural(totals.bookings, "booking")} for ${guestCount(totals.guests)}.`}
          {totals.waiting > 0 && ` ${totals.waiting} waiting for an answer.`}
        </p>
        {diary.closures.map((closure) => (
          <p key={closure.id} className="mt-2 border-l-3 border-ember pl-4">
            Closed: {closure.reason}
          </p>
        ))}
      </div>
      {floor.tables.length === 0 && (
        <p className="border-l-3 border-ember pl-4">
          This restaurant has no tables yet, so nobody can book.{" "}
          <Link href="/admin/floor/" className="link">
            Set up the floor
          </Link>
        </p>
      )}
      {floor.tables.length > 0 && (diary.services.length > 0 || current.length > 0) && (
        <section
          aria-label="Tables through the day"
          className="hidden border border-hairline bg-white md:block"
        >
          <TableTimeline
            diary={diary}
            tables={floor.tables}
            timeZone={branch.time_zone}
            now={now}
            onOpen={onOpen}
          />
        </section>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section
          aria-labelledby="bookings"
          className={`border border-hairline bg-white px-4 py-3.5 md:px-5 ${over.length === 0 ? "xl:col-span-2" : ""}`}
        >
          <h3 id="bookings" className="text-lg font-semibold">
            Bookings
          </h3>
          {current.length === 0 && <p className="mt-1 text-stone">None on this day.</p>}
          <ul className={over.length === 0 ? "gap-x-12 xl:columns-2" : ""}>
            {current.map((booking) => (
              <BookingRow
                key={booking.id}
                booking={booking}
                timeZone={branch.time_zone}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
        {over.length > 0 && (
          <section
            aria-labelledby="not-coming"
            className="border border-hairline bg-white px-4 py-3.5 md:px-5"
          >
            <h3 id="not-coming" className="text-lg font-semibold">
              Cancelled, expired and no-shows
            </h3>
            <ul>
              {over.map((booking) => (
                <BookingRow
                  key={booking.id}
                  booking={booking}
                  timeZone={branch.time_zone}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function Week({
  from,
  diary,
  onOpen,
  onDay,
}: {
  from: string;
  diary: Diary;
  onOpen?: (id: string) => void;
  onDay: (date: string) => void;
}) {
  const { branch } = useWorkspace();
  const dayOf = (instant: string) => localAt(instant, branch.time_zone).date;
  return (
    <ol className="border border-hairline bg-white">
      {Array.from({ length: 7 }, (_, index) => addDays(from, index)).map((day) => {
        const bookings = diary.reservations.filter((booking) => dayOf(booking.startsAt) === day);
        const totals = countDay(bookings);
        const open = diary.services.some((service) => service.date === day);
        return (
          <li
            key={day}
            className="grid gap-x-8 border-b border-hairline px-4 py-3 last:border-0 md:grid-cols-[17rem_1fr] md:px-5"
          >
            <div>
              <h2>
                <button
                  type="button"
                  onClick={() => onDay(day)}
                  className="link min-h-9 text-left font-semibold"
                >
                  {formatDate(day)}
                </button>
              </h2>
              <p className="text-stone">
                {totals.bookings === 0
                  ? open
                    ? "No bookings"
                    : "Closed"
                  : `${plural(totals.bookings, "booking")} for ${guestCount(totals.guests)}`}
              </p>
            </div>
            <ul>
              {bookings
                .filter((booking) => isOpen(booking) || booking.status === "completed")
                .map((booking) => (
                  <BookingRow
                    key={booking.id}
                    booking={booking}
                    timeZone={branch.time_zone}
                    onOpen={onOpen}
                  />
                ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
