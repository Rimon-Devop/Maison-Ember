import type { Metadata } from "next";
import { Suspense } from "react";
import { T } from "@/components/shared/language";
import { LocationFromQuery } from "@/components/public/location-detail";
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
            <h1 className="type-title">
              <T>Restaurant</T>
            </h1>
            <p className="mt-4 text-lg text-ash">
              <T>Loading the details.</T>
            </p>
          </div>
        }
      >
        <LocationFromQuery />
      </Suspense>
    </SiteShell>
  );
}
