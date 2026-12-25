import type { Metadata } from "next";
import { QrCard } from "@/components/public/qr-card";
import { LOCATIONS } from "@/features/demo/locations";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "QR menu card",
  description: "A printable card that opens the menu for one restaurant.",
};

export default function QrMenuPage() {
  return (
    <SiteShell>
      <QrCard slug={LOCATIONS[0].slug} />
    </SiteShell>
  );
}
