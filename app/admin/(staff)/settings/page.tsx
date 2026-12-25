import type { Metadata } from "next";
import { SettingsPage } from "@/components/dashboard/settings-page";

export const metadata: Metadata = {
  title: "Restaurant settings",
  description: "Opening hours, booking rules and guest information for one restaurant.",
};

export default function Page() {
  return <SettingsPage />;
}
