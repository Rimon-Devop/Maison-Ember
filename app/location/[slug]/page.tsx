import type { Metadata } from "next";
import { LocationView } from "@/components/public/location-detail";
import { SiteShell } from "@/components/public/site-shell";
import { LOCATIONS, findLocation } from "@/features/demo/locations";
import { findable } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCATIONS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, name } = findLocation((await params).slug);
  return findable(`/location/${(await params).slug}/`, {
    title: `${name}, ${city}`,
    description: `Hours, access and booking for ${name}, a fictional restaurant in ${city}.`,
  });
}

export default async function LocationPage({ params }: Props) {
  return (
    <SiteShell>
      <LocationView slug={(await params).slug} />
    </SiteShell>
  );
}
