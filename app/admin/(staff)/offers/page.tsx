import type { Metadata } from "next";
import { OffersPage } from "@/components/dashboard/offers-page";

export const metadata: Metadata = {
  title: "Offers and vouchers",
  description: "Discount codes and gift vouchers of one restaurant.",
};

export default function Page() {
  return <OffersPage />;
}
