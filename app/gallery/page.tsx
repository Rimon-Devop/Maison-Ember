import type { Metadata } from "next";
import { Gallery } from "@/components/public/gallery";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Rooms, food and details from the Maison Ember concept.",
};

export default function GalleryPage() {
  return (
    <SiteShell>
      <div className="gutter-wide py-12 lg:py-20">
        <h1 className="type-title">Gallery</h1>
        <p className="mt-4 mb-6 max-w-[60ch] text-lg text-ash">
          Concept imagery for a fictional restaurant. It does not show a real venue.
        </p>
        <Gallery />
      </div>
    </SiteShell>
  );
}
