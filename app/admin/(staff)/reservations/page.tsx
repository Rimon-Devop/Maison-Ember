import type { Metadata } from "next";
import { ReservationsPage } from "@/components/dashboard/reservations-page";

export const metadata: Metadata = {
  title: "Reservations",
  description: "Bookings of one restaurant by day and week.",
};

export default function Page() {
  return <ReservationsPage />;
}
