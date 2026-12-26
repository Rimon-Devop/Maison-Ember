import type { Metadata } from "next";
import { OrderingPage } from "@/components/dashboard/ordering-page";

export const metadata: Metadata = {
  title: "Ordering",
  description: "Rules for guest orders and the cards for the tables.",
};

export default function Page() {
  return <OrderingPage />;
}
