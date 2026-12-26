import type { Metadata } from "next";
import { KitchenPage } from "@/components/dashboard/kitchen-page";

export const metadata: Metadata = {
  title: "Kitchen",
  description: "Tickets the kitchen of one restaurant works on.",
};

export default function Page() {
  return <KitchenPage />;
}
