import type { OrderStatus } from "@/lib/api/orders";
import type { OrderSummary } from "@/lib/api/staff-orders";

export const ORDER_NAMES: Record<OrderStatus, string> = {
  placed: "Waiting for you",
  accepted: "Accepted",
  preparing: "Cooking",
  ready: "Ready",
  served: "Served",
  collected: "Collected",
  completed: "Finished",
  rejected: "Refused",
  cancelled: "Cancelled",
};
/** Follows "Paid" or "Given back". */
export const METHOD_NAMES = {
  cash: "by cash",
  card: "by card",
  voucher: "with a voucher",
  deposit: "from the deposit",
  online: "online",
};
export const CHANNEL_NAMES: Record<OrderSummary["channel"], string> = {
  online: "Ordered online",
  table: "Ordered from the table",
  staff: "Entered by staff",
};

export interface OrderStep {
  to: OrderStatus;
  label: string;
  /** What the role needs. */
  needs: "orders.write" | "kitchen.write" | "branch.write";
  /** Asks for a reason, which the guest reads. */
  why?: boolean;
}

/** The next steps that make sense. The server checks them again. Closing the bill finishes an order. */
export function orderSteps({ status, mode }: Pick<OrderSummary, "status" | "mode">): OrderStep[] {
  switch (status) {
    case "placed":
      return [
        { to: "accepted", label: "Accept", needs: "orders.write" },
        { to: "rejected", label: "Refuse", needs: "orders.write", why: true },
      ];
    case "accepted":
      return [
        { to: "preparing", label: "Start cooking", needs: "kitchen.write" },
        { to: "cancelled", label: "Cancel order", needs: "orders.write", why: true },
      ];
    case "preparing":
      return [
        { to: "ready", label: "Mark as ready", needs: "kitchen.write" },
        { to: "cancelled", label: "Cancel order", needs: "branch.write", why: true },
      ];
    case "ready":
      return [
        mode === "pickup"
          ? { to: "collected", label: "Collected", needs: "orders.write" }
          : { to: "served", label: "Served", needs: "orders.write" },
      ];
    default:
      return [];
  }
}

export const ORDER_GROUPS: { title: string; statuses: OrderStatus[] }[] = [
  { title: "Waiting for an answer", statuses: ["placed"] },
  { title: "In the kitchen", statuses: ["accepted", "preparing"] },
  { title: "Ready", statuses: ["ready"] },
  { title: "With the guest", statuses: ["served", "collected"] },
  { title: "Closed", statuses: ["completed", "rejected", "cancelled"] },
];
