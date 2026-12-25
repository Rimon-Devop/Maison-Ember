import type { Metadata } from "next";
import { Suspense } from "react";
import { QrCardFromQuery } from "@/components/public/qr-card";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = { title: "QR menu card" };

/** For restaurants added after the site was built. The others have their own page. */
export default function Page() {
  return (
    <SiteShell>
      <Suspense fallback={<div className="min-h-[60svh]" />}>
        <QrCardFromQuery />
      </Suspense>
    </SiteShell>
  );
}
