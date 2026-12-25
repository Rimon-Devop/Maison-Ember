import type { Metadata } from "next";
import { LocationDetail } from "@/components/public/location-detail";
import { SiteShell } from "@/components/public/site-shell";
import { LOCATIONS, findLocation } from "@/features/demo/locations";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCATIONS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, name } = findLocation((await params).slug);
  return {
    title: `${name}, ${city}`,
    description: `Hours, access and booking for ${name}, a fictional restaurant in ${city}.`,
  };
}

export default async function LocationPage({ params }: Props) {
  return (
    <SiteShell>
      <LocationDetail location={findLocation((await params).slug)} />
    </SiteShell>
  );
}
