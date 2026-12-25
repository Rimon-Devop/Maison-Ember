import type { Metadata } from "next";
import { ActivityPage } from "@/components/dashboard/activity-page";

export const metadata: Metadata = {
  title: "Changes",
  description: "The record of changes at one Maison Ember restaurant.",
};

export default function Page() {
  return <ActivityPage />;
}
