import * as z from "zod/mini";
import { call, Nothing } from "./call";
import { toApiError } from "./errors";
import { getAccess } from "./staff";
import { getLocation } from "./locations";
import type { PublicLocation } from "@/features/locations/public";

/** Everything a guest can do. The server decides; these calls only send and check. */

const Time = z.object({ startsAt: z.string(), label: z.string(), available: z.boolean() });
export const Times = z.object({
  times: z.array(Time),
  reason: z.nullable(z.enum(["closed", "closed_that_day", "too_late", "no_tables", "full"])),
});
export const RESERVATION_STATUS = [
  "pending_request",
  "held",
  "confirmed",
  "seated",
  "completed",
  "cancelled",
  "no_show",
  "expired",
] as const;
const Booking = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(RESERVATION_STATUS),
  version: z.int(),
  guests: z.int(),
  startsAt: z.string(),
  endsAt: z.string(),
  timeZone: z.string(),
  changeUntil: z.string(),
  canChange: z.boolean(),
  expiresAt: z.nullable(z.string()),
  name: z.string(),
  note: z.nullable(z.string()),
  locationId: z.uuid(),
  city: z.string(),
  restaurant: z.string(),
  maxGuests: z.int(),
  windowDays: z.int(),
  token: z.optional(z.string()),
});
const Wait = z.object({
  status: z.enum(["waiting", "offered", "booked", "closed"]),
  version: z.int(),
  guests: z.int(),
  date: z.string(),
  earliest: z.string(),
  latest: z.string(),
  offeredStart: z.nullable(z.string()),
  offerExpiresAt: z.nullable(z.string()),
  timeZone: z.string(),
  city: z.string(),
  restaurant: z.string(),
  token: z.optional(z.string()),
});
export type Time = z.infer<typeof Time>;
export type Times = z.infer<typeof Times>;
export type Booking = z.infer<typeof Booking>;
export type Wait = z.infer<typeof Wait>;
export type ReservationStatus = (typeof RESERVATION_STATUS)[number];

/**
 * A plain request, so guests do not download the account library. A demo restaurant is private to
 * its visitor, so those calls go through the signed-in client.
 */
async function guest<T>(
  name: string,
  args: Record<string, unknown>,
  schema: z.ZodMiniType<T>,
  demo = false,
): Promise<T> {
  if (demo) {
    // The generated types name one function at a time, and this helper serves them all.
    return call((client) => client.rpc(name as "find_times", args as never), schema);
  }
  try {
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: key,
        "content-type": "application/json",
        "x-correlation-id": crypto.randomUUID(),
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    const body: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) throw body;
    return z.parse(schema, body);
  } catch (cause) {
    throw toApiError(cause);
  }
}

export interface Contact {
  name: string;
  email: string;
  phone: string;
  agreed: boolean;
}
const contactArgs = (contact: Contact) => ({
  p_name: contact.name,
  p_email: contact.email,
  p_phone: contact.phone,
  p_agreed: contact.agreed,
});

export const findTimes = (locationId: string, date: string, guests: number, demo = false) =>
  guest("find_times", { p_location_id: locationId, p_date: date, p_guests: guests }, Times, demo);

/** Repeating a call with the same key never makes a second booking. */
export const createBooking = (
  request: { locationId: string; startsAt: string; guests: number; note: string; key: string },
  contact: Contact,
  demo = false,
) =>
  guest(
    "create_booking",
    {
      p_location_id: request.locationId,
      p_starts_at: request.startsAt,
      p_guests: request.guests,
      p_note: request.note,
      p_key: request.key,
      ...contactArgs(contact),
    },
    Booking,
    demo,
  );

export const openBooking = (token: string) =>
  guest("open_booking", { p_token: token }, z.nullable(Booking));
export const findNewTimes = (token: string, date: string, guests: number) =>
  guest("find_new_times", { p_token: token, p_date: date, p_guests: guests }, Times);
export const moveBooking = (token: string, version: number, startsAt: string, guests: number) =>
  guest(
    "move_booking",
    { p_token: token, p_version: version, p_starts_at: startsAt, p_guests: guests },
    Booking,
  );
export const cancelBooking = (token: string, version: number) =>
  guest("cancel_booking", { p_token: token, p_version: version }, Booking);

export const joinWaitlist = (
  request: { locationId: string; date: string; guests: number; earliest: string; latest: string },
  contact: Contact,
  demo = false,
) =>
  guest(
    "join_waitlist",
    {
      p_location_id: request.locationId,
      p_date: request.date,
      p_guests: request.guests,
      p_earliest: request.earliest,
      p_latest: request.latest,
      ...contactArgs(contact),
    },
    Wait,
    demo,
  );
export const openWaitlist = (token: string) =>
  guest("open_waitlist", { p_token: token }, z.nullable(Wait));
export const acceptOffer = (token: string) => guest("accept_offer", { p_token: token }, Booking);
export const leaveWaitlist = (token: string) =>
  guest("leave_waitlist", { p_token: token }, Nothing);

export const sendEventInquiry = (
  request: {
    locationId: string;
    date: string;
    guests: number;
    format: string;
    budget: number | null;
    details: string;
  },
  contact: Contact,
) =>
  guest(
    "send_event_inquiry",
    {
      p_location_id: request.locationId,
      p_date: request.date || null,
      p_guests: request.guests,
      p_format: request.format,
      p_budget_minor: request.budget,
      p_details: request.details,
      ...contactArgs(contact),
    },
    Nothing,
  );
export const sendMessage = (locationId: string | null, message: string, contact: Contact) =>
  guest(
    "send_message",
    {
      p_location_id: locationId,
      p_message: message,
      p_name: contact.name,
      p_email: contact.email,
      p_agreed: contact.agreed,
    },
    Nothing,
  );

/** The visitor's own demo restaurant, for trying the guest steps there. */
export async function getDemoPlace(id: string): Promise<PublicLocation | null> {
  const branch = (await getAccess()).find((item) => item.location_id === id && item.is_demo);
  if (!branch) return null;
  const settings = await getLocation(id);
  return {
    id,
    slug: branch.slug,
    city: branch.city,
    name: branch.name,
    currency: branch.currency,
    intro: settings.intro,
    access: settings.access_note,
    hours: settings.hours,
    seatingMinutes: settings.seating_minutes,
    timeZone: branch.time_zone,
    maxParty: settings.max_party,
    windowDays: settings.booking_window_days,
    takesBookings: true,
    builtIn: false,
  };
}
