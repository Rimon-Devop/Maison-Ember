import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { display, ui } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Maison Ember", template: "%s | Maison Ember" },
  description: "A fictional fire-led restaurant concept by Sikder Creative Agency.",
  // The prototype stays out of search until the public site is approved.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#171714" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable}`}>
      <body>{children}</body>
    </html>
  );
}
