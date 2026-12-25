import type { Metadata } from "next";
import { Suspense } from "react";
import { LocationFromQuery } from "@/components/public/location-from-query";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Restaurant",
  description: "Hours, access and booking for one Maison Ember restaurant.",
};

export default function LocationPage() {
  return (
    <SiteShell>
      <Suspense
        fallback={
          <div className="gutter-wide min-h-[70svh] py-20">
            <h1 className="type-title">Restaurant</h1>
            <p className="mt-4 text-lg text-ash">Loading the details.</p>
          </div>
        }
      >
        <LocationFromQuery />
      </Suspense>
    </SiteShell>
  );
}
