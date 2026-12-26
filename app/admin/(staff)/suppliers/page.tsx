import type { Metadata } from "next";
import { SuppliersPage } from "@/components/dashboard/suppliers-page";

export const metadata: Metadata = {
  title: "Suppliers",
  description: "Suppliers, purchases and deliveries of one restaurant.",
};

export default function Page() {
  return <SuppliersPage />;
}
