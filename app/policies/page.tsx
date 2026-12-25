import type { Metadata } from "next";
import { PoliciesView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("policies");

export default function Page() {
  return (
    <SiteShell>
      <PoliciesView />
    </SiteShell>
  );
}
