import * as z from "zod/mini";
import type { OrderLine } from "@/features/ordering/order";
import { call, Nothing } from "./call";
import { ORDER_STATUS, OrderItem, OrderMenu, Quote, toLines } from "./orders";

/** Bills and simulated payments, for staff. */

const Summary = z.object({
  id: z.uuid(),
  version: z.int(),
  tableId: z.nullable(z.uuid()),
  table: z.nullable(z.string()),
  name: z.nullable(z.string()),
  guests: z.nullable(z.int()),
  currency: z.enum(["GBP", "EUR"]),
  openedAt: z.string(),
  closedAt: z.nullable(z.string()),
  total: z.int(),
  tax: z.int(),
  paid: z.int(),
  due: z.int(),
  cooking: z.int(),
  ready: z.int(),
});
const Till = z.object({
  tables: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      area: z.string(),
      seats: z.int(),
      seated: z.nullable(z.int()),
    }),
  ),
  open: z.array(Summary),
  closed: z.array(Summary),
});
const Bill = z.extend(Summary, {
  restaurant: z.string(),
  taxRates: z.array(z.int()),
  /** What is left of the deposit for this visit. */
  deposit: z.int(),
  discounts: z.array(z.object({ amount: z.int(), name: z.string() })),
  orders: z.array(
    z.object({
      id: z.uuid(),
      reference: z.string(),
      status: z.enum(ORDER_STATUS),
      version: z.int(),
      mode: z.enum(["pickup", "dine_in"]),
      channel: z.enum(["online", "table", "staff"]),
      placedAt: z.string(),
      pickupAt: z.nullable(z.string()),
      note: z.nullable(z.string()),
      total: z.int(),
      lines: z.array(z.extend(OrderItem, { due: z.int(), paid: z.boolean() })),
    }),
  ),
  payments: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(["payment", "refund"]),
      method: z.enum(["cash", "card", "voucher", "deposit", "online"]),
      /** The last four characters of a voucher. */
      voucher: z.nullable(z.string()),
      amount: z.int(),
      received: z.nullable(z.int()),
      reason: z.nullable(z.string()),
      at: z.string(),
      left: z.int(),
      actor: z.string(),
    }),
  ),
});
export type BillSummary = z.infer<typeof Summary>;
export type Till = z.infer<typeof Till>;
export type Bill = z.infer<typeof Bill>;
export type Method = "cash" | "card" | "voucher" | "deposit";

export const getTill = (locationId: string) =>
  call((c) => c.rpc("get_till", { p_location_id: locationId }), Till);
export const getTillMenu = (locationId: string) =>
  call((c) => c.rpc("get_till_menu", { p_location_id: locationId }), OrderMenu);
/** An offer's code, or a manager's own discount in hundredths of a percent. */
export interface Discount {
  code: string;
  rate: number | null;
  reason: string;
}
const discountArgs = ({ code, rate }: Discount) => ({
  ...(code && { p_code: code }),
  ...(rate !== null && { p_rate: rate }),
});
export const quoteTillOrder = (
  locationId: string,
  lines: readonly OrderLine[],
  discount: Discount,
) =>
  call(
    (c) =>
      c.rpc("quote_till_order", {
        p_location_id: locationId,
        p_lines: toLines(lines),
        ...discountArgs(discount),
      }),
    Quote,
  );
export const getBill = (id: string) => call((c) => c.rpc("get_bill", { p_bill_id: id }), Bill);

export interface TillOrder {
  locationId: string;
  billId: string | null;
  tableId: string | null;
  guests: number | null;
  name: string;
  readyMinutes: number | null;
  lines: readonly OrderLine[];
  quote: string;
  note: string;
  discount: Discount;
}
/** Returns the bill. Repeating a call with the same key never makes a second order. */
export const sendTillOrder = (order: TillOrder, key: string) =>
  call(
    (c) =>
      c.rpc("send_till_order", {
        p_location_id: order.locationId,
        // The generated types do not know that these may be empty.
        p_bill_id: order.billId as string,
        p_table_id: order.tableId as string,
        p_guests: order.guests as number,
        p_name: order.name,
        p_ready_minutes: order.readyMinutes as number,
        p_lines: toLines(order.lines),
        p_quote: order.quote,
        p_note: order.note,
        p_key: key,
        ...discountArgs(order.discount),
        p_reason: order.discount.reason,
      }),
    z.uuid(),
  );
export const moveBill = (bill: { id: string; version: number }, tableId: string) =>
  call(
    (c) => c.rpc("move_bill", { p_bill_id: bill.id, p_version: bill.version, p_table_id: tableId }),
    Nothing,
  );
export const addPayment = (
  bill: { id: string; version: number },
  payment: {
    method: Method;
    amount: number;
    received: number | null;
    items: string[] | null;
    code: string;
  },
  key: string,
) =>
  call(
    (c) =>
      c.rpc("add_payment", {
        p_bill_id: bill.id,
        p_version: bill.version,
        p_method: payment.method,
        p_amount: payment.amount,
        p_received: payment.received as number,
        p_items: payment.items as string[],
        p_key: key,
        ...(payment.code && { p_code: payment.code }),
      }),
    Nothing,
  );
export const refundPayment = (id: string, amount: number, reason: string, key: string) =>
  call(
    (c) =>
      c.rpc("refund_payment", {
        p_payment_id: id,
        p_amount: amount,
        p_reason: reason,
        p_key: key,
      }),
    Nothing,
  );
export const closeBill = (bill: { id: string; version: number }) =>
  call((c) => c.rpc("close_bill", { p_bill_id: bill.id, p_version: bill.version }), Nothing);
