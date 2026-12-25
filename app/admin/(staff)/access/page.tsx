import type { Metadata } from "next";
import { Overview } from "@/components/dashboard/overview";

export const metadata: Metadata = {
  title: "Staff overview",
  description: "Staff sign-in and private demos for Maison Ember, a fictional restaurant concept.",
};

export default function Page() {
  return <Overview />;
}
