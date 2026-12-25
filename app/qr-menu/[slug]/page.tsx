import type { Metadata } from "next";
import { QrCard } from "@/components/public/qr-card";
import { SiteShell } from "@/components/public/site-shell";
import { LOCATIONS, findLocation } from "@/features/demo/locations";

type Props = { params: Promise<{ slug: string }> };

// London is /qr-menu/.
export const dynamicParams = false;
export function generateStaticParams() {
  return LOCATIONS.slice(1).map((location) => ({ slug: location.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city } = findLocation((await params).slug);
  return {
    title: `${city} QR menu card`,
    description: `A printable card that opens the ${city} menu.`,
  };
}

export default async function LocationQrPage({ params }: Props) {
  return (
    <SiteShell>
      <QrCard location={findLocation((await params).slug)} />
    </SiteShell>
  );
}
