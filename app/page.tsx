import type { Metadata } from "next";
import { HomeView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("home");

export default function Page() {
  return (
    <SiteShell overlayHeader>
      <HomeView />
    </SiteShell>
  );
}
