import type { Metadata } from "next";
import { ToOverview } from "@/components/dashboard/to-overview";

export const metadata: Metadata = {
  title: "Staff area",
  description: "Opens the overview of the staff area.",
};

export default function Page() {
  return <ToOverview />;
}
