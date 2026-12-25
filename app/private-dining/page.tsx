import type { Metadata } from "next";
import { PrivateDiningView } from "./view";
import { SiteShell } from "@/components/public/site-shell";
import { pageMetadata } from "@/features/content/metadata";

export const metadata: Metadata = pageMetadata("private-dining");

export default function Page() {
  return (
    <SiteShell>
      <PrivateDiningView />
    </SiteShell>
  );
}
