import type { Metadata } from "next";
import { TillPage } from "@/components/dashboard/till-page";

export const metadata: Metadata = {
  title: "Till",
  description: "Bills, orders and simulated payments of one restaurant.",
};

export default function Page() {
  return <TillPage />;
}
