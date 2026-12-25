"use client";

import { useState } from "react";
import {
  BOOKINGS,
  DINNER_MIN,
  SAMPLE_NOW,
  SERVICE_END,
  SERVICE_START,
  TABLES,
  TURNOVER_MIN,
  span,
  type SampleBooking,
} from "@/features/demo/tonight";
import { formatMinute } from "@/features/reservations/request";

const HOURS = Array.from(
  { length: (SERVICE_END - SERVICE_START) / 30 },
  (_, i) => SERVICE_START + i * 30,
);
const bookingsFor = (code: string) => BOOKINGS.filter((booking) => booking.table === code);
const guests = (count: number) => (count === 1 ? "1 guest" : `${count} guests`);
const statusLabel = (booking: SampleBooking) =>
  booking.status === "seated" ? "Seated" : "Confirmed";

export function TableViews() {
  const [view, setView] = useState<"timeline" | "list">("timeline");
  return (
    <section aria-labelledby="tables" className="border border-hairline bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-hairline px-4 py-1.5">
        <h2 id="tables" className="text-lg font-semibold">
          Tables
        </h2>
        {/* Phones always get the list, so the switch only appears when both views fit. */}
        <div role="group" aria-label="Table view" className="hidden gap-1 md:flex">
          {(["timeline", "list"] as const).map((option) => (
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
      {view === "timeline" && (
        <div className="hidden md:block">
          <Timeline />
        </div>
      )}
      <div className={view === "timeline" ? "md:hidden" : ""}>
        <TableList />
      </div>
    </section>
  );
}

function Timeline() {
  return (
    <>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-20">
          {HOURS.map((minute) => (
            <div
              key={minute}
              className="absolute inset-y-0 border-l border-[#e9e6e0] pl-1 text-sm text-ink-soft tabular-nums"
              style={{ left: `${span(SERVICE_START, minute - SERVICE_START).width}%` }}
            >
              {formatMinute(minute)}
            </div>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-20">
          <div
            className="absolute inset-y-0 border-l-2 border-ember"
            style={{ left: `${span(SERVICE_START, SAMPLE_NOW - SERVICE_START).width}%` }}
          />
        </div>
        <ul className="relative pt-7">
          {TABLES.map((table) => (
            <li key={table.code} className="flex h-8 items-center border-t border-[#e9e6e0]">
              <p className="w-20 shrink-0 pl-4">
                <strong className="font-semibold">{table.code}</strong>{" "}
                <span className="text-stone">
                  <span className="sr-only">seats </span>
                  {table.seats}
                </span>
              </p>
              <div className="relative h-6 flex-1">
                {table.blocked && (
                  <p className="absolute inset-0 truncate border border-dashed border-stone bg-paper px-2 leading-5.5">
                    Blocked: {table.blocked}
                  </p>
                )}
                {bookingsFor(table.code).map((booking) => {
                  const dinner = span(booking.start, DINNER_MIN);
                  const turnover = span(booking.start + DINNER_MIN, TURNOVER_MIN);
                  return (
                    <div key={booking.guest}>
                      <p
                        className={`absolute inset-y-0 truncate border border-charcoal px-2 leading-5.5 ${
                          booking.status === "seated" ? "bg-pine text-white" : "bg-white"
                        }`}
                        style={{ left: `${dinner.left}%`, width: `${dinner.width}%` }}
                      >
                        {booking.guest}, {booking.party}
                        <span className="sr-only">
                          {" "}
                          guests, {formatMinute(booking.start)} to{" "}
                          {formatMinute(booking.start + DINNER_MIN)}, {statusLabel(booking)}
                        </span>
                      </p>
                      {turnover.width > 0 && (
                        <div
                          aria-hidden
                          className="turnover absolute inset-y-0"
                          style={{ left: `${turnover.left}%`, width: `${turnover.width}%` }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <ul
        aria-hidden
        className="flex flex-wrap gap-x-6 gap-y-1 border-t border-hairline px-4 py-2.5"
      >
        <Key swatch="border border-charcoal bg-pine">Seated</Key>
        <Key swatch="border border-charcoal bg-white">Confirmed</Key>
        <Key swatch="turnover">Turnover, {TURNOVER_MIN} min</Key>
        <Key swatch="border border-dashed border-stone bg-paper">Blocked</Key>
        <Key swatch="w-0.5! bg-ember">Now</Key>
      </ul>
    </>
  );
}

function Key({ swatch, children }: { swatch: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span className={`inline-block h-4 w-6 ${swatch}`} />
      <span>{children}</span>
    </li>
  );
}

function TableList() {
  return (
    <ul>
      {TABLES.map((table) => {
        const bookings = bookingsFor(table.code);
        return (
          <li
            key={table.code}
            className="flex gap-4 border-b border-hairline px-4 py-3 last:border-0"
          >
            <p className="w-20 shrink-0">
              <strong className="font-semibold">{table.code}</strong>
              <span className="block text-stone">{table.seats} seats</span>
            </p>
            <div className="flex-1">
              {table.blocked && <p>Blocked: {table.blocked}</p>}
              {!table.blocked && bookings.length === 0 && (
                <p className="text-stone">Free tonight</p>
              )}
              {bookings.map((booking) => (
                <p key={booking.guest} className="py-0.5">
                  <span className="font-semibold tabular-nums">
                    {formatMinute(booking.start)} to {formatMinute(booking.start + DINNER_MIN)}
                  </span>{" "}
                  {booking.guest}, {guests(booking.party)}. {statusLabel(booking)}
                </p>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
