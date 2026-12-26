import * as z from "zod/mini";
import { Nothing } from "./call";
import { guest } from "./guest-call";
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
/** A simulated payment as its guest sees it. */
export const GuestPayment = z.object({
  id: z.uuid(),
  method: z.enum(["simulated", "voucher"]),
  amount: z.int(),
  status: z.enum(["waiting", "processing", "paid", "expired", "cancelled"]),
  /** The last attempt was refused. */
  declined: z.boolean(),
  expiresAt: z.nullable(z.string()),
  voucher: z.nullable(z.string()),
  refunded: z.int(),
});
export type GuestPayment = z.infer<typeof GuestPayment>;
export const Booking = z.object({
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
  inAccount: z.boolean(),
  maxGuests: z.int(),
  windowDays: z.int(),
  currency: z.enum(["GBP", "EUR"]),
  payments: z.array(GuestPayment),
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

export interface Contact {
  name: string;
  email: string;
  phone: string;
  agreed: boolean;
}
export const contactArgs = (contact: Contact) => ({
  p_name: contact.name,
  p_email: contact.email,
  p_phone: contact.phone,
  p_agreed: contact.agreed,
});

export const findTimes = (locationId: string, date: string, guests: number) =>
  guest("find_times", { p_location_id: locationId, p_date: date, p_guests: guests }, Times);

/** Repeating a call with the same key never makes a second booking. */
export const createBooking = (
  request: { locationId: string; startsAt: string; guests: number; note: string; key: string },
  contact: Contact,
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
    takesOrders: true,
    // Asked for separately, by the page that needs it.
    deposit: 0,
    depositFrom: 1,
    builtIn: false,
  };
}
