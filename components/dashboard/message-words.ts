import type { MessageStatus } from "@/lib/api/notifications";

export const MESSAGE_TOPICS: Record<string, string> = {
  "booking.confirmed": "Booking confirmation",
  "booking.requested": "Booking request received",
  "booking.changed": "Booking changed",
  "booking.cancelled": "Booking cancelled",
  "booking.reminder": "Reminder",
  "booking.expired": "Table no longer held",
  "waitlist.joined": "Waitlist entry",
  "waitlist.offered": "Table offered",
  "order.placed": "Order received",
  "order.accepted": "Order confirmed",
  "order.ready": "Order ready",
  "order.rejected": "Order refused",
  "order.cancelled": "Order cancelled",
  "payment.refunded": "Money given back",
  "inquiry.received": "Inquiry received",
  "message.received": "Message received",
  "summary.daily": "Daily summary",
};

export const MESSAGE_STATUS_NAMES: Record<MessageStatus, string> = {
  queued: "Waiting",
  captured: "Written",
  skipped: "Not needed",
  failed: "Failed",
};
