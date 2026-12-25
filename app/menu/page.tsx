import type { Metadata } from "next";
import { MenuBoard } from "@/components/public/menu-board";
import { SiteShell } from "@/components/public/site-shell";
import { LOCATIONS } from "@/features/demo/locations";

export const metadata: Metadata = {
  title: "Menu",
  description: "Sample menus for London, Paris and Amsterdam, with diet and allergen filters.",
};

export default function MenuPage() {
  return (
    <SiteShell>
      <MenuBoard slug={LOCATIONS[0].slug} />
    </SiteShell>
  );
}
