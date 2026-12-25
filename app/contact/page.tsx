import type { Metadata } from "next";
import { ContactView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("contact");

export default function Page() {
  return (
    <SiteShell>
      <ContactView />
    </SiteShell>
  );
}
