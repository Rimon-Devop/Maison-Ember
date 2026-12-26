import * as z from "zod/mini";
import { call, Nothing } from "./call";
import { ORDER_STATUS, OrderItem, type OrderStatus } from "./orders";

/** Orders and the ordering rules, for staff. */

const Summary = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(ORDER_STATUS),
  version: z.int(),
  channel: z.enum(["online", "table", "staff"]),
  mode: z.enum(["pickup", "dine_in"]),
  table: z.nullable(z.string()),
  name: z.nullable(z.string()),
  pickupAt: z.nullable(z.string()),
  placedAt: z.string(),
  total: z.int(),
  currency: z.enum(["GBP", "EUR"]),
  hasNote: z.boolean(),
  dishes: z.int(),
});
const Detail = z.extend(Summary, {
  note: z.nullable(z.string()),
  lines: z.array(OrderItem),
  subtotal: z.int(),
  discount: z.int(),
  tax: z.int(),
  taxRate: z.int(),
  contact: z.nullable(
    z.object({
      name: z.string(),
      erased: z.boolean(),
      full: z.boolean(),
      email: z.nullable(z.string()),
      phone: z.nullable(z.string()),
    }),
  ),
  events: z.array(
    z.object({
      id: z.int(),
      at: z.string(),
      from: z.nullable(z.enum(ORDER_STATUS)),
      to: z.enum(ORDER_STATUS),
      reason: z.nullable(z.string()),
      actor: z.string(),
    }),
  ),
});
const Ordering = z.object({
  version: z.int(),
  takesOrders: z.boolean(),
  tableOrders: z.boolean(),
  leadMinutes: z.int(),
  perSlot: z.int(),
  taxRate: z.int(),
  tables: z.array(z.object({ id: z.uuid(), code: z.string(), link: z.string() })),
});
export type OrderSummary = z.infer<typeof Summary>;
export type OrderDetail = z.infer<typeof Detail>;
export type Ordering = z.infer<typeof Ordering>;

export const listOrders = (locationId: string, date: string) =>
  call((c) => c.rpc("list_orders", { p_location_id: locationId, p_date: date }), z.array(Summary));
export const getOrder = (id: string) => call((c) => c.rpc("get_order", { p_order_id: id }), Detail);
export const setOrderStatus = (
  order: { id: string; version: number },
  status: OrderStatus,
  reason = "",
) =>
  call(
    (c) =>
      c.rpc("set_order_status", {
        p_order_id: order.id,
        p_version: order.version,
        p_status: status,
        p_reason: reason,
      }),
    Nothing,
  );

export const getOrdering = (locationId: string) =>
  call((c) => c.rpc("get_ordering", { p_location_id: locationId }), Ordering);
export const saveOrdering = (locationId: string, rules: Omit<Ordering, "tables">) =>
  call(
    (c) =>
      c.rpc("save_ordering", {
        p_location_id: locationId,
        p_version: rules.version,
        p_takes_orders: rules.takesOrders,
        p_table_orders: rules.tableOrders,
        p_lead_minutes: rules.leadMinutes,
        p_per_slot: rules.perSlot,
        p_tax_rate: rules.taxRate,
      }),
    Nothing,
  );
export const renewTableCode = (locationId: string, tableId: string) =>
  call(
    (c) => c.rpc("renew_table_code", { p_location_id: locationId, p_table_id: tableId }),
    Nothing,
  );
