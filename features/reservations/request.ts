import type { DemoLocation } from "@/features/demo/locations";

export const MAX_ONLINE_PARTY = 6;
export const BOOKING_WINDOW_DAYS = 45;

const SERVICE_START_MIN = 17 * 60 + 30;
const LAST_START_MIN = 20 * 60 + 30;
const STEP_MIN = 30;

export interface DiningRequest {
  guests: number;
  date: string;
}

export type RequestCheck =
  { ok: true; request: DiningRequest } | { ok: false; field: "guests" | "date"; message: string };

/** Calendar date at the restaurant, not on the visitor's device. */
export function localToday(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Built from parts because browsers disagree on the comma after the weekday. */
export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(date);
  const month = part({ month: "long" });
  return `${part({ weekday: "long" })} ${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

/** Early feedback only. The server will repeat every rule once booking exists. */
export function checkRequest(
  location: Pick<DemoLocation, "city" | "timeZone" | "closedDays">,
  guestsValue: string | null,
  dateValue: string | null,
  now: Date,
): RequestCheck {
  const guests = Number(guestsValue);
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_ONLINE_PARTY) {
    return {
      ok: false,
      field: "guests",
      message: `Choose between 1 and ${MAX_ONLINE_PARTY} guests.`,
    };
  }
  if (!dateValue || !isCalendarDate(dateValue)) {
    return { ok: false, field: "date", message: "Choose a date." };
  }
  const today = localToday(location.timeZone, now);
  if (dateValue < today) {
    return { ok: false, field: "date", message: "That date has passed. Choose a later one." };
  }
  if (dateValue > addDays(today, BOOKING_WINDOW_DAYS)) {
    return {
      ok: false,
      field: "date",
      message: `Tables open ${BOOKING_WINDOW_DAYS} days ahead. Choose an earlier date.`,
    };
  }
  if (location.closedDays.includes(new Date(`${dateValue}T00:00:00Z`).getUTCDay())) {
    return {
      ok: false,
      field: "date",
      message: `${location.city} is closed on Mondays and Tuesdays. Choose another day.`,
    };
  }
  return { ok: true, request: { guests, date: dateValue } };
}

/** Start times a dinner service offers: last start leaves two hours before closing. */
export function serviceStartTimes(): string[] {
  const times: string[] = [];
  for (let minute = SERVICE_START_MIN; minute <= LAST_START_MIN; minute += STEP_MIN) {
    times.push(formatMinute(minute));
  }
  return times;
}

export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
