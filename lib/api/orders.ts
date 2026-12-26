import * as z from "zod/mini";
import { MenuContent } from "@/features/menus/menu";
import type { OrderLine } from "@/features/ordering/order";
import { type Contact, contactArgs, GuestPayment, Times } from "./bookings";
import { call, Nothing } from "./call";
import { guest } from "./guest-call";

/** Ordering for guests. Only dishes, choices and quantities are sent. Prices come back. */

export const ORDER_STATUS = [
  "placed",
  "accepted",
  "preparing",
  "ready",
  "served",
  "collected",
  "completed",
  "rejected",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];
const Currency = z.enum(["GBP", "EUR"]);

export const OrderMenu = z.object({
  id: z.uuid(),
  slug: z.string(),
  city: z.string(),
  restaurant: z.string(),
  currency: Currency,
  timeZone: z.string(),
  takesOrders: z.boolean(),
  leadMinutes: z.int(),
  demo: z.boolean(),
  sections: MenuContent.shape.sections,
  soldOut: z.array(z.string()),
  /** Offers that guests may see. The till's menu has none. */
  offers: z._default(
    z.array(
      z.object({
        code: z.string(),
        name: z.string(),
        channels: z.array(z.enum(["online", "table", "staff"])),
      }),
    ),
    [],
  ),
});
const Picked = z.object({ choice: z.string(), name: z.string(), price: z.int() });
export const Quote = z.object({
  currency: Currency,
  problems: z.array(
    z.object({
      line: z.int(),
      reason: z.enum(["gone", "sold_out", "not_enough", "choices"]),
      name: z.nullable(z.string()),
    }),
  ),
  lines: z.array(
    z.object({ name: z.string(), options: z.array(Picked), unit: z.int(), total: z.int() }),
  ),
  quote: z.nullable(z.string()),
  subtotal: z.optional(z.int()),
  discount: z.optional(z.int()),
  tax: z.optional(z.int()),
  taxRate: z.optional(z.int()),
  total: z.optional(z.int()),
  offer: z.nullish(z.object({ code: z.string(), name: z.string() })),
  offerProblem: z.nullish(z.string()),
});
export const OrderItem = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  options: z.array(Picked),
  quantity: z.int(),
  unit: z.int(),
  total: z.int(),
  note: z.nullable(z.string()),
});
export const Order = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(ORDER_STATUS),
  version: z.int(),
  mode: z.enum(["pickup", "dine_in"]),
  table: z.nullable(z.string()),
  pickupAt: z.nullable(z.string()),
  placedAt: z.string(),
  timeZone: z.string(),
  city: z.string(),
  restaurant: z.string(),
  currency: Currency,
  taxRate: z.int(),
  subtotal: z.int(),
  discount: z.int(),
  tax: z.int(),
  total: z.int(),
  name: z.nullable(z.string()),
  note: z.nullable(z.string()),
  lines: z.array(OrderItem),
  steps: z.array(
    z.object({ status: z.enum(ORDER_STATUS), at: z.string(), reason: z.nullable(z.string()) }),
  ),
  canCancel: z.boolean(),
  offer: z.nullable(z.string()),
  payments: z.array(GuestPayment),
  /** What can still be paid online. */
  due: z.int(),
  inAccount: z.boolean(),
  token: z.optional(z.string()),
});
const Table = z.object({
  locationId: z.uuid(),
  city: z.string(),
  restaurant: z.string(),
  table: z.string(),
  open: z.boolean(),
});
export type OrderMenu = z.infer<typeof OrderMenu>;
export type Quote = z.infer<typeof Quote>;
export type Order = z.infer<typeof Order>;
export type OrderItem = z.infer<typeof OrderItem>;
export type Table = z.infer<typeof Table>;

const PickupTimes = z.object({
  times: Times.shape.times,
  reason: z.nullable(z.enum(["no_orders", "closed_that_day", "too_late", "full"])),
});

export const toLines = (lines: readonly OrderLine[]) =>
  lines.map(({ itemId, options, quantity, note }) => ({
    itemId,
    options,
    quantity,
    ...(note && { note }),
  }));

export const getOrderMenu = (locationId: string) =>
  guest("order_menu", { p_location_id: locationId }, OrderMenu);
export const openTable = (code: string) => guest("open_table", { p_code: code }, z.nullable(Table));
export const quoteOrder = (
  locationId: string,
  lines: readonly OrderLine[],
  atTable: boolean,
  code: string,
) =>
  guest(
    "quote_order",
    {
      p_location_id: locationId,
      p_lines: toLines(lines),
      p_at_table: atTable,
      p_code: code || null,
    },
    Quote,
  );
export const findPickupTimes = (locationId: string, date: string) =>
  guest("find_pickup_times", { p_location_id: locationId, p_date: date }, PickupTimes);

export interface OrderRequest {
  locationId: string;
  lines: readonly OrderLine[];
  quote: string;
  pickupAt: string | null;
  table: string | null;
  note: string;
  /** An offer's code, or empty. */
  code: string;
}
/** Repeating a call with the same key never makes a second order. */
export const placeOrder = (request: OrderRequest, contact: Contact, key: string) =>
  guest(
    "place_order",
    {
      p_location_id: request.locationId,
      p_lines: toLines(request.lines),
      p_quote: request.quote,
      p_pickup_at: request.pickupAt,
      p_table: request.table,
      p_note: request.note,
      p_key: key,
      p_code: request.code || null,
      ...contactArgs(contact),
    },
    Order,
  );
export const openOrder = (token: string) =>
  guest("open_order", { p_token: token }, z.nullable(Order));
export const cancelOrder = (token: string, version: number) =>
  guest("cancel_order", { p_token: token, p_version: version }, Order);

/* What a guest with an account sees. */

const Visits = z.object({
  bookings: z.array(
    z.object({
      id: z.uuid(),
      reference: z.string(),
      status: z.string(),
      guests: z.int(),
      startsAt: z.string(),
      endsAt: z.string(),
      timeZone: z.string(),
      city: z.string(),
    }),
  ),
  orders: z.array(
    z.object({
      id: z.uuid(),
      reference: z.string(),
      status: z.enum(ORDER_STATUS),
      mode: z.enum(["pickup", "dine_in"]),
      placedAt: z.string(),
      pickupAt: z.nullable(z.string()),
      timeZone: z.string(),
      total: z.int(),
      currency: Currency,
      city: z.string(),
      dishes: z.string(),
    }),
  ),
});
const Preferences = z.object({
  locationId: z.nullable(z.uuid()),
  guests: z.nullable(z.int()),
  note: z.nullable(z.string()),
});
export type Visits = z.infer<typeof Visits>;
export type Preferences = z.infer<typeof Preferences>;

export const getVisits = () => call((c) => c.rpc("my_visits"), Visits);
export const getPreferences = () => call((c) => c.rpc("my_preferences"), Preferences);
export const savePreferences = (value: Preferences) =>
  guest(
    "save_preferences",
    { p_location_id: value.locationId, p_guests: value.guests, p_note: value.note },
    Nothing,
  );
export const claimLink = (token: string) =>
  call((c) => c.rpc("claim_link", { p_token: token }), Nothing);
export const deleteAccount = () => call((c) => c.rpc("delete_my_account"), Nothing);
