import type { Metadata } from "next";
import { StaffPage } from "@/components/dashboard/staff-page";

export const metadata: Metadata = {
  title: "Staff",
  description: "Roles and invitations for one Maison Ember restaurant.",
};

export default function Page() {
  return <StaffPage />;
}
