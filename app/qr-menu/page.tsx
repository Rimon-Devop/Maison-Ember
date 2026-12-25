import type { Metadata } from "next";
import { Suspense } from "react";
import { QrCard } from "@/components/public/qr-card";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "QR menu card",
  description: "A printable card that opens the menu for one restaurant.",
};

export default function QrMenuPage() {
  return (
    <SiteShell>
      <Suspense
        fallback={
          <div className="surface-paper gutter-wide min-h-[70svh] py-20">
            <h1 className="type-title">Menu card for the table</h1>
          </div>
        }
      >
        <QrCard />
      </Suspense>
    </SiteShell>
  );
}
