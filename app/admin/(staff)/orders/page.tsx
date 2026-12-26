import type { Metadata } from "next";
import { OrdersPage } from "@/components/dashboard/orders-page";

export const metadata: Metadata = {
  title: "Orders",
  description: "Pickup and table orders of one restaurant.",
};

export default function Page() {
  return <OrdersPage />;
}
