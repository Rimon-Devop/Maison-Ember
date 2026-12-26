import type { Metadata } from "next";
import { NotificationsPage } from "@/components/dashboard/notifications-page";

export const metadata: Metadata = {
  title: "Messages to guests",
  description: "Confirmations, reminders and daily summaries of one restaurant. None is sent.",
};

export default function Page() {
  return <NotificationsPage />;
}
