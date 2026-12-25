import type { Metadata } from "next";
import { GalleryView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("gallery");

export default function Page() {
  return (
    <SiteShell>
      <GalleryView />
    </SiteShell>
  );
}
