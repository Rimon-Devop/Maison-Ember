import type { Metadata } from "next";
import { StockPage } from "@/components/dashboard/stock-page";

export const metadata: Metadata = {
  title: "Stock",
  description: "Ingredients, recipes and stock changes of one restaurant.",
};

export default function Page() {
  return <StockPage />;
}
