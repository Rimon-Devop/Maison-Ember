import * as z from "zod/mini";
import { call, Nothing } from "./call";
import { guest } from "./guest-call";

/** Offers and vouchers. */

const Currency = z.enum(["GBP", "EUR"]);
export const CHANNELS = ["online", "table", "staff"] as const;
export type Channel = (typeof CHANNELS)[number];

const Offers = z.object({
  offers: z.array(
    z.object({
      id: z.uuid(),
      version: z.int(),
      code: z.string(),
      name: z.string(),
      /** In hundredths of a percent. */
      rate: z.int(),
      channels: z.array(z.enum(CHANNELS)),
      /** Empty means every dish. */
      dishes: z.array(z.uuid()),
      startsAt: z.string(),
      endsAt: z.string(),
      maxUses: z.nullable(z.int()),
      listed: z.boolean(),
      active: z.boolean(),
      uses: z.int(),
      given: z.int(),
    }),
  ),
  vouchers: z.array(
    z.object({
      id: z.uuid(),
      version: z.int(),
      lastFour: z.string(),
      currency: Currency,
      value: z.int(),
      balance: z.int(),
      expiresAt: z.string(),
      expired: z.boolean(),
      note: z.nullable(z.string()),
      active: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  dishes: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type Offers = z.infer<typeof Offers>;
export type Offer = Offers["offers"][number];
export type Voucher = Offers["vouchers"][number];

export const getOffers = (locationId: string) =>
  call((c) => c.rpc("get_offers", { p_location_id: locationId }), Offers);

export interface OfferDetails {
  code: string;
  name: string;
  rate: number;
  channels: string[];
  dishes: string[];
  firstDay: string;
  lastDay: string;
  maxUses: number | null;
  listed: boolean;
  active: boolean;
}
export const saveOffer = (
  locationId: string,
  offer: { id: string; version: number } | null,
  details: OfferDetails,
) =>
  call(
    (c) =>
      c.rpc("save_offer", {
        p_location_id: locationId,
        // The generated types do not know that these may be empty.
        p_offer_id: (offer?.id ?? null) as string,
        p_version: (offer?.version ?? null) as number,
        p_code: details.code,
        p_name: details.name,
        p_rate: details.rate,
        p_channels: details.channels,
        p_dishes: details.dishes,
        p_first_day: (details.firstDay || null) as string,
        p_last_day: (details.lastDay || null) as string,
        p_max_uses: details.maxUses as number,
        p_listed: details.listed,
        p_active: details.active,
      }),
    z.uuid(),
  );

/** The full code is in this answer only. The same key gives the same voucher again. */
export const issueVoucher = (
  locationId: string,
  voucher: { amount: number; lastDay: string; note: string },
  key: string,
) =>
  call(
    (c) =>
      c.rpc("issue_voucher", {
        p_location_id: locationId,
        p_amount: voucher.amount,
        p_last_day: (voucher.lastDay || null) as string,
        p_note: voucher.note,
        p_key: key,
      }),
    z.object({ id: z.uuid(), code: z.string() }),
  );
const Movements = z.array(
  z.object({
    id: z.int(),
    kind: z.enum(["issue", "redeem", "reversal"]),
    amount: z.int(),
    balance: z.int(),
    at: z.string(),
    city: z.string(),
    order: z.nullable(z.string()),
  }),
);
export const getVoucher = (id: string) =>
  call((c) => c.rpc("get_voucher", { p_voucher_id: id }), Movements);
export const setVoucher = (voucher: { id: string; version: number }, active: boolean) =>
  call(
    (c) =>
      c.rpc("set_voucher", {
        p_voucher_id: voucher.id,
        p_version: voucher.version,
        p_active: active,
      }),
    Nothing,
  );
export const checkVoucher = (locationId: string, code: string) =>
  call(
    (c) => c.rpc("check_voucher", { p_location_id: locationId, p_code: code }),
    z.object({
      problem: z.nullable(z.string()),
      lastFour: z.nullish(z.string()),
      balance: z.nullish(z.int()),
    }),
  );

/* A guest's own vouchers */

const MyVouchers = z.array(
  z.object({
    id: z.uuid(),
    lastFour: z.string(),
    currency: Currency,
    balance: z.int(),
    expiresAt: z.string(),
    active: z.boolean(),
    uses: z.array(z.object({ at: z.string(), amount: z.int(), city: z.string() })),
  }),
);
export const getMyVouchers = () => call((c) => c.rpc("my_vouchers"), MyVouchers);
export const keepVoucher = (code: string) =>
  guest("save_voucher", { p_code: code }, z.object({ problem: z.nullable(z.string()) }));
