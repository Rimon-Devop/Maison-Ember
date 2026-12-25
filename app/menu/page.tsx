import type { Metadata } from "next";
import { MenuBoard } from "@/components/public/menu-board";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = { title: "Menu" };

export default function MenuPage() {
  return (
    <SiteShell>
      <MenuBoard />
    </SiteShell>
  );
}
