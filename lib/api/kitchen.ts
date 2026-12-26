import * as z from "zod/mini";
import { call, Nothing } from "./call";
import { ORDER_STATUS } from "./orders";

/** Kitchen tickets. They hold no name, contact or amount. */

const Ticket = z.object({
  id: z.uuid(),
  reference: z.string(),
  status: z.enum(ORDER_STATUS),
  version: z.int(),
  mode: z.enum(["pickup", "dine_in"]),
  table: z.nullable(z.string()),
  dueAt: z.nullable(z.string()),
  queuedAt: z.string(),
  startedAt: z.nullable(z.string()),
  readyAt: z.nullable(z.string()),
  handedAt: z.nullable(z.string()),
  note: z.nullable(z.string()),
  lines: z.array(
    z.object({
      id: z.uuid(),
      quantity: z.int(),
      name: z.string(),
      options: z.array(z.string()),
      note: z.nullable(z.string()),
      done: z.boolean(),
    }),
  ),
});
export type Ticket = z.infer<typeof Ticket>;

export const listTickets = (locationId: string) =>
  call(
    (c) => c.rpc("list_tickets", { p_location_id: locationId }),
    z.object({ now: z.string(), tickets: z.array(Ticket) }),
  );
export const markDish = (lineId: string, done: boolean) =>
  call((c) => c.rpc("mark_dish", { p_line_id: lineId, p_done: done }), Nothing);
export const dismissTicket = (orderId: string) =>
  call((c) => c.rpc("dismiss_ticket", { p_order_id: orderId }), Nothing);
