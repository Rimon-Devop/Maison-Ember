import type { Metadata } from "next";
import { PaymentsPage } from "@/components/dashboard/payments-page";

export const metadata: Metadata = {
  title: "Payments",
  description: "Simulated online payments and deposits of one restaurant.",
};

export default function Page() {
  return <PaymentsPage />;
}
