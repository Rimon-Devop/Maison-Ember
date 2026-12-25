import type { ReservationStatus } from "@/lib/api/bookings";
import type { BookingSummary } from "@/lib/api/staff-bookings";

export const STATUS_NAMES: Record<ReservationStatus, string> = {
  pending_request: "Waiting for you",
  held: "Held",
  confirmed: "Confirmed",
  seated: "Seated",
  completed: "Finished",
  cancelled: "Cancelled",
  no_show: "No-show",
  expired: "Expired",
};
export const SOURCE_NAMES: Record<BookingSummary["source"], string> = {
  online: "Booked online",
  staff: "Added by staff",
  walk_in: "Walk-in",
  waitlist: "From the waitlist",
};

/** Bookings that still use a table. */
export const isOpen = ({ status }: BookingSummary) =>
  ["pending_request", "held", "confirmed", "seated"].includes(status);

export const tableNames = (tables: readonly { code: string }[]) =>
  tables.length === 0
    ? "no table"
    : `${tables.length === 1 ? "table" : "tables"} ${tables.map((table) => table.code).join(" and ")}`;

/** The sentence above a day, counting only bookings that still use or used a table. */
export function countDay(bookings: readonly BookingSummary[]) {
  const live = bookings.filter((booking) => isOpen(booking) || booking.status === "completed");
  return {
    bookings: live.length,
    guests: live.reduce((sum, booking) => sum + booking.guests, 0),
    seated: live.filter((booking) => booking.status === "seated").length,
    toArrive: live.filter((booking) => ["confirmed", "pending_request"].includes(booking.status))
      .length,
    waiting: live.filter((booking) => booking.status === "pending_request").length,
  };
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** Position inside a window as percentages, cut at its edges. */
export function place(from: number, to: number, window: { start: number; end: number }) {
  const total = window.end - window.start;
  const left = Math.min(Math.max(from, window.start), window.end);
  const right = Math.min(Math.max(to, window.start), window.end);
  return { left: ((left - window.start) / total) * 100, width: ((right - left) / total) * 100 };
}
