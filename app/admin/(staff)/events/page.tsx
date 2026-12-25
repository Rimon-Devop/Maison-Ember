import type { Metadata } from "next";
import { EventsPage } from "@/components/dashboard/events-page";

export const metadata: Metadata = {
  title: "Inquiries",
  description: "Private dining inquiries and messages from guests.",
};

export default function Page() {
  return <EventsPage />;
}
