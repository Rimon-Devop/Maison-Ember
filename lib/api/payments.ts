import * as z from "zod/mini";
import { Booking } from "./bookings";
import { call, Nothing } from "./call";
import { guest } from "./guest-call";
import { Order } from "./orders";

/** Simulated payments. No card details are asked for, and no money moves. */

/** Repeating a call with the same key never pays twice. */
export const payBooking = (token: string, key: string) =>
  guest("pay", { p_token: token, p_kind: "reservation", p_key: key }, Booking);
export const payOrder = (token: string, key: string) =>
  guest("pay", { p_token: token, p_kind: "order", p_key: key }, Order);
export const checkBooking = (token: string) =>
  guest("check_payment", { p_token: token, p_kind: "reservation" }, Booking);
export const checkOrder = (token: string) =>
  guest("check_payment", { p_token: token, p_kind: "order" }, Order);

const Refused = z.object({ problem: z.string() });
/** Returns the order, or the reason why the code did not work. */
export const payWithVoucher = (token: string, code: string, key: string) =>
  guest(
    "pay_with_voucher",
    { p_token: token, p_code: code, p_key: key },
    z.union([Order, Refused]),
  );

/* Staff */

export const SCENARIOS = ["paid", "declined", "slow", "late", "silent"] as const;
const Payments = z.object({
  version: z.int(),
  deposit: z.int(),
  depositFrom: z.int(),
  manual: z.boolean(),
  demo: z.boolean(),
  scenario: z.enum(SCENARIOS),
  payments: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(["order", "deposit"]),
      method: z.enum(["simulated", "voucher"]),
      status: z.enum(["waiting", "processing", "paid", "expired", "cancelled"]),
      declined: z.boolean(),
      amount: z.int(),
      left: z.int(),
      at: z.string(),
      reference: z.string(),
      startsAt: z.nullable(z.string()),
      voucher: z.nullable(z.string()),
      attempts: z.int(),
      events: z.array(
        z.object({
          kind: z.enum(["captured", "refunded"]),
          amount: z.int(),
          reason: z.nullable(z.string()),
          at: z.string(),
        }),
      ),
    }),
  ),
});
export type Payments = z.infer<typeof Payments>;
export type OnlinePayment = Payments["payments"][number];
export type Scenario = Payments["scenario"];

export const getPayments = (locationId: string) =>
  call((c) => c.rpc("get_payments", { p_location_id: locationId }), Payments);
export const refundOnlinePayment = (id: string, amount: number, reason: string, key: string) =>
  call(
    (c) =>
      c.rpc("refund_online_payment", {
        p_payment_id: id,
        p_amount: amount,
        p_reason: reason,
        p_key: key,
      }),
    Nothing,
  );
export const saveDeposit = (locationId: string, version: number, amount: number, from: number) =>
  call(
    (c) =>
      c.rpc("save_deposit", {
        p_location_id: locationId,
        p_version: version,
        p_amount: amount,
        p_from: from,
      }),
    Nothing,
  );
export const setScenario = (locationId: string, scenario: Scenario) =>
  call(
    (c) => c.rpc("set_payment_scenario", { p_location_id: locationId, p_scenario: scenario }),
    Nothing,
  );
