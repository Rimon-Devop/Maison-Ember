import type { Metadata } from "next";
import { WaitlistPage } from "@/components/dashboard/waitlist-page";

export const metadata: Metadata = {
  title: "Waitlist",
  description: "Guests who wait for a table at one restaurant.",
};

export default function Page() {
  return <WaitlistPage />;
}
