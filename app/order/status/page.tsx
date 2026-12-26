import type { Metadata } from "next";
import { OrderStatusPage } from "@/components/order/order-status";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = {
  title: "Your order",
  description: "Follow a Maison Ember order with your private link.",
};

export default function Page() {
  return (
    <SiteShell>
      <div className="surface-paper gutter-wide min-h-[60svh] py-12 lg:py-20">
        <OrderStatusPage />
      </div>
    </SiteShell>
  );
}
