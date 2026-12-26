import type { Metadata } from "next";
import { AnalyticsPage } from "@/components/dashboard/analytics-page";

export const metadata: Metadata = {
  title: "Reports",
  description: "Bookings, table use, orders, payments and stock of one restaurant or several.",
};

export default function Page() {
  return <AnalyticsPage />;
}
