import type { Metadata } from "next";
import { ExperienceView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("experience");

export default function Page() {
  return (
    <SiteShell>
      <ExperienceView />
    </SiteShell>
  );
}
