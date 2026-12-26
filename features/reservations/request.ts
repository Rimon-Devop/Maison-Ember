import { DAY_NAMES } from "@/features/locations/hours";
import type { PublicLocation } from "@/features/locations/public";
import { currentLocale, t } from "@/lib/words";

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
    new Intl.DateTimeFormat(currentLocale(), { timeZone: "UTC", ...options }).format(date);
  const month = part({ month: "long" });
  return `${part({ weekday: "long" })} ${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

/** Early feedback only. The server repeats every rule. */
export function checkRequest(
  location: Pick<PublicLocation, "city" | "timeZone" | "hours" | "maxParty" | "windowDays">,
  guestsValue: string | null,
  dateValue: string | null,
  now: Date,
): RequestCheck {
  const guests = Number(guestsValue);
  if (!Number.isInteger(guests) || guests < 1 || guests > location.maxParty) {
    return {
      ok: false,
      field: "guests",
      message: t("Choose between 1 and {n} guests.", { n: location.maxParty }),
    };
  }
  if (!dateValue || !isCalendarDate(dateValue)) {
    return { ok: false, field: "date", message: t("Choose a date.") };
  }
  const today = localToday(location.timeZone, now);
  if (dateValue < today) {
    return { ok: false, field: "date", message: t("That date has passed. Choose a later one.") };
  }
  if (dateValue > addDays(today, location.windowDays)) {
    return {
      ok: false,
      field: "date",
      message: t("Tables open {n} days ahead. Choose an earlier date.", { n: location.windowDays }),
    };
  }
  const day = new Date(`${dateValue}T00:00:00Z`).getUTCDay();
  if (!location.hours.some((service) => service.day === day)) {
    return {
      ok: false,
      field: "date",
      message: t("{city} is closed on {day}s. Choose another day.", {
        city: t(location.city),
        day: t(DAY_NAMES[day]!),
      }),
    };
  }
  return { ok: true, request: { guests, date: dateValue } };
}

export const guestCount = (count: number) =>
  count === 1 ? t("1 guest") : t("{n} guests", { n: count });

const partsAt = (instant: number, timeZone: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );

/** The restaurant's own date and clock at a moment, such as 2027-01-14 and 19:30. */
export function localAt(instant: string | number | Date, timeZone: string) {
  const { year, month, day, hour, minute } = partsAt(new Date(instant).getTime(), timeZone);
  return { date: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
}

/**
 * The moment a restaurant's clock shows this date and time. In the hour that a clock change skips,
 * it moves on by the change, and in the hour that happens twice it is the first of the two.
 */
export function instantOf(date: string, time: string, timeZone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const offset = (at: number) => {
    const local = localAt(at, timeZone);
    return Date.parse(`${local.date}T${local.time}:00Z`) - Math.floor(at / 60_000) * 60_000;
  };
  const before = offset(wall - 86_400_000);
  const first = wall - before;
  if (offset(first) === before) return new Date(first);
  const second = wall - offset(wall + 86_400_000);
  const matches = localAt(second, timeZone);
  return new Date(`${matches.date}T${matches.time}` === `${date}T${time}` ? second : first);
}
