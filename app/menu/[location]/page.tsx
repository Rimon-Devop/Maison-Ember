import type { Metadata } from "next";
import { MenuBoard } from "@/components/public/menu-board";
import { SiteShell } from "@/components/public/site-shell";
import { LOCATIONS, findLocation } from "@/features/demo/locations";
import { findable } from "@/lib/seo";

type Props = { params: Promise<{ location: string }> };

// London is /menu/. The others are built as pages so the right prices show before scripts load.
export const dynamicParams = false;
export function generateStaticParams() {
  return LOCATIONS.slice(1).map((location) => ({ location: location.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city } = findLocation((await params).location);
  return findable(`/menu/${(await params).location}/`, {
    title: `${city} menu`,
    description: `Sample ${city} menu with diet and allergen filters.`,
  });
}

export default async function LocationMenuPage({ params }: Props) {
  return (
    <SiteShell>
      <MenuBoard slug={(await params).location} />
    </SiteShell>
  );
}
