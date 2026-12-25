import type { Metadata } from "next";
import { StaffAccess } from "@/components/dashboard/staff-access";

export const metadata: Metadata = {
  title: "Staff access",
  description: "Staff sign-in and private demos for Maison Ember, a fictional restaurant concept.",
};

export default function Page() {
  return <StaffAccess />;
}
