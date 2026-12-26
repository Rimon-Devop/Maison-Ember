"use client";

import { Gallery } from "@/components/public/gallery";
import { Words } from "@/components/shared/language";
import { usePage } from "@/lib/api/public-documents";

export function GalleryView() {
  const page = usePage("gallery");
  return (
    <div className="gutter-wide py-12 lg:py-20">
      <h1 className="type-title">
        <Words>{page.title}</Words>
      </h1>
      <p className="mt-4 mb-6 max-w-[60ch] text-lg text-ash">
        <Words>{page.intro}</Words>
      </p>
      <Gallery photos={page.photos} />
    </div>
  );
}
