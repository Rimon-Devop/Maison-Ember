"use client";

import { guestCount, localAt } from "@/features/reservations/request";
import type { BookingSummary, Diary, FloorTable } from "@/lib/api/staff-bookings";
import { isOpen, place, STATUS_NAMES } from "./booking-words";

const HALF_HOUR = 1_800_000;
const ms = (instant: string) => Date.parse(instant);

/** Tables down the side and the evening across. Phones get the list instead. */
export function TableTimeline({
  diary,
  tables,
  timeZone,
  now,
  onOpen,
}: {
  diary: Diary;
  tables: readonly FloorTable[];
  timeZone: string;
  now: number;
  onOpen?: (id: string) => void;
}) {
  const shown = diary.reservations.filter(
    (booking) => isOpen(booking) || booking.status === "completed",
  );
  const starts = [...diary.services, ...shown].map((item) => ms(item.startsAt));
  const ends = [...diary.services, ...shown].map((item) => ms(item.endsAt));
  if (starts.length === 0) return null;
  const window = {
    start: Math.floor(Math.min(...starts) / HALF_HOUR) * HALF_HOUR,
    end: Math.ceil(Math.max(...ends) / HALF_HOUR) * HALF_HOUR,
  };
  const step = window.end - window.start > 7 * 2 * HALF_HOUR ? 2 * HALF_HOUR : HALF_HOUR;
  const marks = Array.from(
    { length: Math.ceil((window.end - window.start) / step) },
    (_, index) => window.start + index * step,
  );
  const clock = (instant: number | string) => localAt(instant, timeZone).time;
  const active = tables.filter((table) => table.active);
  return (
    <>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-20">
          {marks.map((mark) => (
            <div
              key={mark}
              className="absolute inset-y-0 border-l border-[#e9e6e0] pl-1 text-sm text-ink-soft tabular-nums"
              style={{ left: `${place(mark, mark, window).left}%` }}
            >
              {clock(mark)}
            </div>
          ))}
          {now > window.start && now < window.end && (
            <div
              className="absolute inset-y-0 z-10 border-l-2 border-ember"
              style={{ left: `${place(now, now, window).left}%` }}
            />
          )}
        </div>
        <ul className="relative pt-7">
          {active.map((table) => (
            <li key={table.id} className="flex h-9 items-center border-t border-[#e9e6e0]">
              <p className="w-20 shrink-0 pl-4">
                <strong className="font-semibold">{table.code}</strong>{" "}
                <span className="text-stone">
                  <span className="sr-only">seats </span>
                  {table.max}
                </span>
              </p>
              <div className="relative h-7 flex-1">
                {diary.blocks
                  .filter((block) => block.tables.some((item) => item.id === table.id))
                  .map((block) => {
                    const at = place(ms(block.startsAt), ms(block.endsAt), window);
                    return (
                      at.width > 0 && (
                        <p
                          key={block.id}
                          className="absolute inset-y-0 truncate border border-dashed border-stone bg-paper px-2 leading-6.5"
                          style={{ left: `${at.left}%`, width: `${at.width}%` }}
                        >
                          Blocked: {block.reason}
                        </p>
                      )
                    );
                  })}
                {shown
                  .filter((booking) => booking.tables.some((item) => item.id === table.id))
                  .map((booking) => (
                    <TimelineBooking
                      key={booking.id}
                      booking={booking}
                      window={window}
                      clock={clock}
                      onOpen={onOpen}
                    />
                  ))}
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
        <Key swatch="border-2 border-ember bg-white">Waiting for you</Key>
        <Key swatch="turnover">Clearing the table</Key>
        <Key swatch="border border-dashed border-stone bg-paper">Blocked</Key>
        <Key swatch="w-0.5! bg-ember">Now</Key>
      </ul>
    </>
  );
}

function TimelineBooking({
  booking,
  window,
  clock,
  onOpen,
}: {
  booking: BookingSummary;
  window: { start: number; end: number };
  clock: (instant: string) => string;
  onOpen?: (id: string) => void;
}) {
  const dinner = place(ms(booking.startsAt), ms(booking.endsAt), window);
  const clearing = place(ms(booking.endsAt), ms(booking.freeAt), window);
  const look =
    booking.status === "seated"
      ? "border border-charcoal bg-pine text-white"
      : booking.status === "pending_request" || booking.status === "held"
        ? "border-2 border-ember bg-white"
        : "border border-charcoal bg-white";
  const className = `absolute inset-y-0 truncate px-2 text-left leading-6 ${look}`;
  const style = { left: `${dinner.left}%`, width: `${dinner.width}%` };
  const text = (
    <>
      {booking.name}, {booking.guests}
      <span className="sr-only">
        {" "}
        guests, {clock(booking.startsAt)} to {clock(booking.endsAt)}, {STATUS_NAMES[booking.status]}
      </span>
    </>
  );
  return (
    <>
      {onOpen ? (
        <button
          type="button"
          onClick={() => onOpen(booking.id)}
          className={`${className} hover:underline`}
          style={style}
        >
          {text}
        </button>
      ) : (
        <p className={className} style={style}>
          {text}
        </p>
      )}
      {clearing.width > 0 && (
        <div
          aria-hidden
          className="turnover absolute inset-y-0"
          style={{ left: `${clearing.left}%`, width: `${clearing.width}%` }}
        />
      )}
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

export function BookingRow({
  booking,
  timeZone,
  onOpen,
  children,
}: {
  booking: BookingSummary;
  timeZone: string;
  onOpen?: (id: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex break-inside-avoid flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline py-2 last:border-0">
      <span className="w-12 font-semibold tabular-nums">
        {localAt(booking.startsAt, timeZone).time}
      </span>
      <span className="min-w-0 flex-1 basis-40">
        {onOpen ? (
          <button
            type="button"
            onClick={() => onOpen(booking.id)}
            className="link min-h-8 text-left font-semibold break-words"
          >
            {booking.name}
          </button>
        ) : (
          <span className="font-semibold">{booking.name}</span>
        )}
        <span className="block text-stone">
          {guestCount(booking.guests)}
          {booking.tables.length > 0 &&
            `, ${booking.tables.map((table) => table.code).join(" and ")}`}
          {booking.hasNote && ", has a note"}
        </span>
      </span>
      <span
        className={
          booking.status === "pending_request" ? "font-semibold text-ember" : "text-charcoal"
        }
      >
        {STATUS_NAMES[booking.status]}
      </span>
      {children}
    </li>
  );
}
