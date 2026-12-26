import type { Metadata } from "next";
import { LocationList } from "@/components/public/location-list";
import { SiteShell } from "@/components/public/site-shell";
import { findable } from "@/lib/seo";

export const metadata: Metadata = findable("/locations/", {
  title: "Locations",
  description: "Maison Ember in London, Paris and Amsterdam: three fictional restaurants.",
});

export default function LocationsPage() {
  return (
    <SiteShell>
      <LocationList />
    </SiteShell>
  );
}
