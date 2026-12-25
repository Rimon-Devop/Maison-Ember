import type { Metadata } from "next";
import { TonightOverview } from "@/components/dashboard/tonight-overview";

export const metadata: Metadata = { title: "Staff overview" };

export default function AdminPage() {
  return <TonightOverview />;
}
