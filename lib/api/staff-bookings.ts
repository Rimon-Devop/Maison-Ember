import * as z from "zod/mini";
import { RESERVATION_STATUS, type ReservationStatus, Times } from "./bookings";
import { call, Nothing } from "./call";
import { MessageStatus } from "./notifications";

/** Bookings, floor, waitlist, inquiries and messages for staff. */

const TableRef = z.object({ id: z.uuid(), code: z.string() });
const Summary = z.object({
  id: z.uuid(),
  reference: z.string(),
  name: z.string(),
  guests: z.int(),
  startsAt: z.string(),
  endsAt: z.string(),
  freeAt: z.string(),
  source: z.enum(["online", "staff", "walk_in", "waitlist"]),
  hasNote: z.boolean(),
  version: z.int(),
  status: z.enum(RESERVATION_STATUS),
  tables: z.array(TableRef),
});
const Contact = z.object({
  name: z.string(),
  erased: z.boolean(),
  full: z.boolean(),
  email: z.nullable(z.string()),
  phone: z.nullable(z.string()),
});
const Span = { id: z.uuid(), startsAt: z.string(), endsAt: z.string(), reason: z.string() };
const Diary = z.object({
  services: z.array(z.object({ date: z.string(), startsAt: z.string(), endsAt: z.string() })),
  reservations: z.array(Summary),
  blocks: z.array(z.object({ ...Span, tables: z.array(TableRef) })),
  closures: z.array(z.object(Span)),
});
const Detail = z.extend(Summary, {
  note: z.nullable(z.string()),
  expiresAt: z.nullable(z.string()),
  createdAt: z.string(),
  contact: Contact,
  events: z.array(
    z.object({
      id: z.int(),
      at: z.string(),
      kind: z.enum(["created", "status", "moved", "corrected"]),
      from: z.nullable(z.enum(RESERVATION_STATUS)),
      to: z.enum(RESERVATION_STATUS),
      reason: z.nullable(z.string()),
      actor: z.string(),
    }),
  ),
  messages: z.array(
    z.object({ id: z.int(), topic: z.string(), dueAt: z.string(), status: MessageStatus }),
  ),
});
const Table = z.object({
  id: z.uuid(),
  code: z.string(),
  areaId: z.uuid(),
  min: z.int(),
  max: z.int(),
  shape: z.enum(["round", "rectangle"]),
  x: z.int(),
  y: z.int(),
  autoBook: z.boolean(),
  active: z.boolean(),
  version: z.int(),
  booking: z.nullable(Summary),
  turnover: z.boolean(),
  block: z.nullable(z.object({ id: z.uuid(), reason: z.string(), endsAt: z.string() })),
  nextAt: z.nullable(z.string()),
});
const Floor = z.object({
  at: z.string(),
  areas: z.array(z.object({ id: z.uuid(), name: z.string() })),
  groups: z.array(
    z.object({ id: z.uuid(), min: z.int(), max: z.int(), tableIds: z.array(z.uuid()) }),
  ),
  closure: z.nullable(z.string()),
  tables: z.array(Table),
});
const Waiting = z.object({
  id: z.uuid(),
  status: z.enum(["waiting", "offered", "booked", "closed"]),
  version: z.int(),
  guests: z.int(),
  date: z.string(),
  earliest: z.string(),
  latest: z.string(),
  offeredStart: z.nullable(z.string()),
  offerExpiresAt: z.nullable(z.string()),
  offerEnded: z.boolean(),
  createdAt: z.string(),
  contact: Contact,
});
export const STAGES = ["new", "contacted", "quoted", "accepted", "declined", "closed"] as const;
const Inquiry = z.object({
  id: z.uuid(),
  date: z.string(),
  guests: z.int(),
  format: z.string(),
  budget: z.nullable(z.int()),
  quote: z.nullable(z.int()),
  currency: z.enum(["GBP", "EUR"]),
  details: z.nullable(z.string()),
  stage: z.enum(STAGES),
  version: z.int(),
  createdAt: z.string(),
  contact: Contact,
  events: z.array(
    z.object({
      id: z.int(),
      at: z.string(),
      stage: z.enum(STAGES),
      note: z.nullable(z.string()),
      actor: z.string(),
    }),
  ),
});
const Message = z.object({
  id: z.uuid(),
  message: z.string(),
  status: z.enum(["new", "answered", "closed"]),
  version: z.int(),
  createdAt: z.string(),
  forGroup: z.boolean(),
  contact: Contact,
});

export type BookingSummary = z.infer<typeof Summary>;
export type BookingDetail = z.infer<typeof Detail>;
export type GuestContact = z.infer<typeof Contact>;
export type Diary = z.infer<typeof Diary>;
export type FloorTable = z.infer<typeof Table>;
export type Floor = z.infer<typeof Floor>;
export type Waiting = z.infer<typeof Waiting>;
export type Inquiry = z.infer<typeof Inquiry>;
export type Stage = (typeof STAGES)[number];
export type Message = z.infer<typeof Message>;

export const listReservations = (locationId: string, from: string, days: number) =>
  call(
    (c) => c.rpc("list_reservations", { p_location_id: locationId, p_from: from, p_days: days }),
    Diary,
  );
export const getReservation = (id: string) =>
  call((c) => c.rpc("get_reservation", { p_reservation_id: id }), Detail);
export const findStaffTimes = (
  locationId: string,
  date: string,
  guests: number,
  reservationId?: string,
) =>
  call(
    (c) =>
      c.rpc("find_staff_times", {
        p_location_id: locationId,
        p_date: date,
        p_guests: guests,
        ...(reservationId && { p_reservation_id: reservationId }),
      }),
    Times,
  );

export interface NewBooking {
  startsAt: string | null;
  guests: number;
  name: string;
  email: string;
  phone: string;
  note: string;
  /** Null lets the server choose the smallest free table. */
  tableIds: string[] | null;
  walkIn: boolean;
  key: string;
}
// The generated types do not show which arguments may be null, so these are cast where they can be.
export const addReservation = (locationId: string, booking: NewBooking) =>
  call(
    (c) =>
      c.rpc("add_reservation", {
        p_location_id: locationId,
        p_starts_at: booking.startsAt as string,
        p_guests: booking.guests,
        p_name: booking.name,
        p_email: booking.email,
        p_phone: booking.phone,
        p_note: booking.note,
        p_table_ids: booking.tableIds as string[],
        p_walk_in: booking.walkIn,
        p_key: booking.key,
      }),
    z.uuid(),
  );
export const moveReservation = (
  booking: Pick<BookingSummary, "id" | "version">,
  startsAt: string,
  guests: number,
  tableIds: string[] | null,
) =>
  call(
    (c) =>
      c.rpc("move_reservation", {
        p_reservation_id: booking.id,
        p_version: booking.version,
        p_starts_at: startsAt,
        p_guests: guests,
        p_table_ids: tableIds as string[],
      }),
    Nothing,
  );
export const setReservationStatus = (
  booking: Pick<BookingSummary, "id" | "version">,
  status: ReservationStatus,
  reason = "",
) =>
  call(
    (c) =>
      c.rpc("set_reservation_status", {
        p_reservation_id: booking.id,
        p_version: booking.version,
        p_status: status,
        p_reason: reason,
      }),
    Nothing,
  );
export const correctReservation = (
  booking: Pick<BookingSummary, "id" | "version">,
  status: ReservationStatus,
  reason: string,
) =>
  call(
    (c) =>
      c.rpc("correct_reservation", {
        p_reservation_id: booking.id,
        p_version: booking.version,
        p_status: status,
        p_reason: reason,
      }),
    Nothing,
  );

export const getFloor = (locationId: string, at: string | null) =>
  call((c) => c.rpc("get_floor", { p_location_id: locationId, p_at: at as string }), Floor);
export const saveArea = (locationId: string, areaId: string | null, name: string) =>
  call(
    (c) =>
      c.rpc("save_area", { p_location_id: locationId, p_area_id: areaId as string, p_name: name }),
    z.uuid(),
  );
export const saveTable = (
  locationId: string,
  existing: Pick<FloorTable, "id" | "version"> | null,
  table: Pick<
    FloorTable,
    "areaId" | "code" | "min" | "max" | "shape" | "x" | "y" | "autoBook" | "active"
  >,
) =>
  call(
    (c) =>
      c.rpc("save_table", {
        p_location_id: locationId,
        p_table_id: (existing?.id ?? null) as string,
        p_version: (existing?.version ?? null) as number,
        p_area_id: table.areaId,
        p_code: table.code,
        p_min: table.min,
        p_max: table.max,
        p_shape: table.shape,
        p_x: table.x,
        p_y: table.y,
        p_auto_book: table.autoBook,
        p_active: table.active,
      }),
    z.uuid(),
  );
export const addTableGroup = (locationId: string, tableIds: string[], min: number, max: number) =>
  call(
    (c) =>
      c.rpc("add_table_group", {
        p_location_id: locationId,
        p_table_ids: tableIds,
        p_min: min,
        p_max: max,
      }),
    z.uuid(),
  );
export const removeTableGroup = (locationId: string, groupId: string) =>
  call(
    (c) => c.rpc("remove_table_group", { p_location_id: locationId, p_group_id: groupId }),
    Nothing,
  );
export const blockTables = (
  locationId: string,
  tableIds: string[],
  from: string,
  to: string,
  reason: string,
) =>
  call(
    (c) =>
      c.rpc("block_tables", {
        p_location_id: locationId,
        p_table_ids: tableIds,
        p_from: from,
        p_to: to,
        p_reason: reason,
      }),
    z.uuid(),
  );
export const releaseBlock = (locationId: string, blockId: string) =>
  call((c) => c.rpc("release_block", { p_location_id: locationId, p_block_id: blockId }), Nothing);
export const addClosure = (
  locationId: string,
  from: string,
  to: string,
  reason: string,
  keepBookings: boolean,
) =>
  call(
    (c) =>
      c.rpc("add_closure", {
        p_location_id: locationId,
        p_from: from,
        p_to: to,
        p_reason: reason,
        p_keep_bookings: keepBookings,
      }),
    z.uuid(),
  );
export const removeClosure = (locationId: string, closureId: string) =>
  call(
    (c) => c.rpc("remove_closure", { p_location_id: locationId, p_closure_id: closureId }),
    Nothing,
  );

export const listWaitlist = (locationId: string) =>
  call((c) => c.rpc("list_waitlist", { p_location_id: locationId }), z.array(Waiting));
export const offerTable = (
  entry: Pick<Waiting, "id" | "version">,
  startsAt: string,
  minutes: number,
) =>
  call(
    (c) =>
      c.rpc("offer_table", {
        p_entry_id: entry.id,
        p_version: entry.version,
        p_starts_at: startsAt,
        p_minutes: minutes,
      }),
    Nothing,
  );
export const closeWaitlistEntry = (entry: Pick<Waiting, "id" | "version">) =>
  call(
    (c) => c.rpc("close_waitlist_entry", { p_entry_id: entry.id, p_version: entry.version }),
    Nothing,
  );

export const listInquiries = (locationId: string) =>
  call((c) => c.rpc("list_inquiries", { p_location_id: locationId }), z.array(Inquiry));
export const updateInquiry = (
  inquiry: Pick<Inquiry, "id" | "version">,
  stage: Stage,
  quote: number | null,
  note: string,
) =>
  call(
    (c) =>
      c.rpc("update_inquiry", {
        p_inquiry_id: inquiry.id,
        p_version: inquiry.version,
        p_stage: stage,
        p_quote_minor: quote as number,
        p_note: note,
      }),
    Nothing,
  );
export const listMessages = (locationId: string) =>
  call((c) => c.rpc("list_messages", { p_location_id: locationId }), z.array(Message));
export const setMessageStatus = (
  locationId: string,
  message: Pick<Message, "id" | "version">,
  status: Message["status"],
) =>
  call(
    (c) =>
      c.rpc("set_message_status", {
        p_location_id: locationId,
        p_message_id: message.id,
        p_version: message.version,
        p_status: status,
      }),
    Nothing,
  );
