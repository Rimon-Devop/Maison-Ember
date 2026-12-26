import type { Metadata } from "next";
import { SiteShell } from "@/components/public/site-shell";
import { findable } from "@/lib/seo";
import { DemoView } from "./view";

export const metadata: Metadata = findable("/demo/", {
  title: "Behind the scenes",
  description: "Two short films of the booking, till, kitchen, stock and report tools at work.",
});

export default function Page() {
  return (
    <SiteShell>
      <DemoView />
    </SiteShell>
  );
}
