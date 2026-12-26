import * as z from "zod/mini";
import { call, Nothing } from "./call";

/** Messages the restaurant would send. They are written and kept here, and nothing leaves the site. */
export const MESSAGE_STATUSES = ["queued", "captured", "skipped", "failed"] as const;
export const MessageStatus = z.enum(MESSAGE_STATUSES);
export type MessageStatus = z.infer<typeof MessageStatus>;

const Notifications = z.object({
  demo: z.boolean(),
  failing: z.boolean(),
  counts: z.record(MessageStatus, z.int()),
  messages: z.array(
    z.object({
      id: z.int(),
      topic: z.string(),
      status: MessageStatus,
      plannedAt: z.string(),
      nextAt: z.nullable(z.string()),
      reason: z.nullable(z.string()),
      language: z.nullable(z.enum(["en", "nl"])),
      subject: z.nullable(z.string()),
      body: z.nullable(z.string()),
      to: z.nullable(z.string()),
      log: z.array(
        z.object({
          at: z.string(),
          outcome: z.enum(["captured", "skipped", "failed", "retried"]),
          reason: z.nullable(z.string()),
        }),
      ),
    }),
  ),
});
export type Notifications = z.infer<typeof Notifications>;
export type Notification = Notifications["messages"][number];

/** 50 at a time, newest first. */
export const PAGE_SIZE = 50;
export const getNotifications = (
  locationId: string,
  status: MessageStatus | null,
  before: number | null,
) =>
  call(
    (c) =>
      c.rpc("get_notifications", {
        p_location_id: locationId,
        ...(status && { p_status: status }),
        ...(before && { p_before: before }),
      }),
    Notifications,
  );
export const retryNotification = (locationId: string, id: number) =>
  call(
    (c) => c.rpc("retry_notification", { p_location_id: locationId, p_message_id: id }),
    MessageStatus,
  );
export const setFailing = (locationId: string, failing: boolean) =>
  call(
    (c) => c.rpc("set_notifications_failing", { p_location_id: locationId, p_failing: failing }),
    Nothing,
  );
