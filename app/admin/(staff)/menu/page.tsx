import type { Metadata } from "next";
import { MenuPage } from "@/components/dashboard/menu-page";

export const metadata: Metadata = {
  title: "Menu editor",
  description: "Dishes, prices, allergens and availability of one restaurant.",
};

export default function Page() {
  return <MenuPage />;
}
