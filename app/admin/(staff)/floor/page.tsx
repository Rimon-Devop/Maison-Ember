import type { Metadata } from "next";
import { FloorPage } from "@/components/dashboard/floor-page";

export const metadata: Metadata = {
  title: "Floor plan",
  description: "Tables, blocks and seating of one restaurant at a chosen time.",
};

export default function Page() {
  return <FloorPage />;
}
