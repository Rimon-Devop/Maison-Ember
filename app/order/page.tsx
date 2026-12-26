import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderPage } from "@/components/order/order-page";
import { SiteShell } from "@/components/public/site-shell";
import { findable } from "@/lib/seo";

export const metadata: Metadata = findable("/order/", {
  title: "Order for pickup",
  description: "Choose dishes from the live Maison Ember menu and a time to collect them.",
});

export default function Page() {
  return (
    <SiteShell>
      <Suspense fallback={<div className="surface-paper min-h-svh" />}>
        <OrderPage />
      </Suspense>
    </SiteShell>
  );
}
