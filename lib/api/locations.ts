import * as z from "zod/mini";
import { call, Nothing } from "./call";

/** Calls for restaurant records. The server repeats every rule shown in the forms. */

export const Hours = z.array(z.object({ day: z.int(), start: z.int(), end: z.int() }));
const Settings = z.object({
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  currency: z.enum(["GBP", "EUR"]),
  time_zone: z.string(),
  locale: z.string(),
  version: z.int(),
  published: z.boolean(),
  identity_locked: z.boolean(),
  intro: z.string(),
  access_note: z.string(),
  booking_window_days: z.int(),
  min_notice_minutes: z.int(),
  max_party: z.int(),
  slot_minutes: z.int(),
  seating_minutes: z.int(),
  turnover_minutes: z.int(),
  confirm_manually: z.boolean(),
  hours: Hours,
  publish_problems: z.array(z.string()),
  closures: z.array(
    z.object({ id: z.uuid(), startsAt: z.string(), endsAt: z.string(), reason: z.string() }),
  ),
});
const Summary = z.object({
  location_id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  currency: z.enum(["GBP", "EUR"]),
  time_zone: z.string(),
  status: z.enum(["draft", "published", "archived"]),
  version: z.int(),
  staff_count: z.int(),
  days_open: z.int(),
});
export type Service = z.infer<typeof Hours>[number];
export type LocationSettings = z.infer<typeof Settings>;
export type LocationSummary = z.infer<typeof Summary>;
export type LocationStatus = LocationSummary["status"];

export interface Identity {
  name: string;
  city: string;
  currency: string;
  timeZone: string;
  locale: string;
}
const identityArgs = (value: Identity) => ({
  p_name: value.name,
  p_city: value.city,
  p_currency: value.currency,
  p_time_zone: value.timeZone,
  p_locale: value.locale,
});

export const getLocation = async (id: string) =>
  (await call((c) => c.rpc("get_location", { p_location_id: id }), z.tuple([Settings])))[0];

export const listLocations = (orgId: string) =>
  call((c) => c.rpc("list_locations", { p_org_id: orgId }), z.array(Summary));

export const createLocation = (orgId: string, slug: string, identity: Identity) =>
  call(
    (c) => c.rpc("create_location", { p_org_id: orgId, p_slug: slug, ...identityArgs(identity) }),
    z.uuid(),
  );

export const saveIdentity = (id: string, version: number, identity: Identity) =>
  call(
    (c) =>
      c.rpc("save_location_identity", {
        p_location_id: id,
        p_version: version,
        ...identityArgs(identity),
      }),
    Nothing,
  );

export const saveDetails = (
  id: string,
  version: number,
  details: {
    intro: string;
    accessNote: string;
    bookingWindowDays: number;
    minNoticeMinutes: number;
    maxParty: number;
  },
) =>
  call(
    (c) =>
      c.rpc("save_location_details", {
        p_location_id: id,
        p_version: version,
        p_intro: details.intro,
        p_access_note: details.accessNote,
        p_booking_window_days: details.bookingWindowDays,
        p_min_notice_minutes: details.minNoticeMinutes,
        p_max_party: details.maxParty,
      }),
    Nothing,
  );

export const saveHours = (
  id: string,
  version: number,
  plan: { slotMinutes: number; seatingMinutes: number; turnoverMinutes: number; hours: Service[] },
) =>
  call(
    (c) =>
      c.rpc("save_service_hours", {
        p_location_id: id,
        p_version: version,
        p_slot_minutes: plan.slotMinutes,
        p_seating_minutes: plan.seatingMinutes,
        p_turnover_minutes: plan.turnoverMinutes,
        p_hours: plan.hours,
      }),
    Nothing,
  );

export const setLocationStatus = (id: string, version: number, status: LocationStatus) =>
  call(
    (c) =>
      c.rpc("set_location_status", { p_location_id: id, p_version: version, p_status: status }),
    Nothing,
  );

/** Chooses whether online bookings wait for a member of staff. */
export const setManualConfirmation = (id: string, version: number, manual: boolean) =>
  call(
    (c) =>
      c.rpc("set_manual_confirmation", {
        p_location_id: id,
        p_version: version,
        p_manual: manual,
      }),
    Nothing,
  );
