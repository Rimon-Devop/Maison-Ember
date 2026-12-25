import type { Metadata } from "next";
import { Suspense } from "react";
import { MenuFromQuery } from "@/components/public/menu-board";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = { title: "Menu" };

/** For restaurants added after the site was built. The others have their own page. */
export default function Page() {
  return (
    <SiteShell>
      <Suspense fallback={<div className="min-h-[60svh]" />}>
        <MenuFromQuery />
      </Suspense>
    </SiteShell>
  );
}
