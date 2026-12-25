import type { Metadata } from "next";
import { LocationsPage } from "@/components/dashboard/locations-page";

export const metadata: Metadata = {
  title: "All restaurants",
  description: "Add, publish and archive Maison Ember restaurants.",
};

export default function Page() {
  return <LocationsPage />;
}
