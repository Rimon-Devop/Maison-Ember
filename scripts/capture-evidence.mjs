// Screenshots of the built site for phase reports. Usage: node scripts/capture-evidence.mjs <folder>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const folder = process.argv[2];
if (!folder) throw new Error("Pass the output folder");
mkdirSync(folder, { recursive: true });

const port = 4174;
const origin = `http://127.0.0.1:${port}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
const server = spawn(process.execPath, ["scripts/serve-export.mjs", "--port", String(port)]);
await new Promise((ready, fail) => {
  server.stdout.once("data", ready);
  server.stderr.pipe(process.stderr);
  server.once("exit", (code) => fail(new Error(`Local server stopped with code ${code}`)));
});

const routes = {
  home: "/",
  menu: "/menu/",
  "menu-paris": "/menu/paris/",
  experience: "/experience/",
  gallery: "/gallery/",
  locations: "/locations/",
  location: "/location/london/",
  "private-dining": "/private-dining/",
  demo: "/demo/",
  contact: "/contact/",
  policies: "/policies/",
  "qr-menu": "/qr-menu/",
  order: "/order/",
  account: "/account/",
  "manage-booking": "/manage-booking/",
  reservations: "/reservations/",
  "reservations-times": "/reservations/?location=london&guests=2&date=2027-01-14",
  admin: "/admin/",
};
const sizes = { 320: 700, 390: 844, 768: 1024, 1440: 900, 1920: 1080 };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  await Promise.all(
    Object.entries(sizes).map(async ([width, height]) => {
      const page = await browser.newPage({
        viewport: { width: Number(width), height },
        reducedMotion: "reduce",
      });
      await page.clock.setFixedTime(new Date("2027-01-06T12:00:00Z"));
      for (const [name, route] of Object.entries(routes)) {
        await page.goto(origin + route);
        await page.getByRole("heading", { level: 1 }).waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          // Pictures below the fold load on scroll, which a full-page screenshot never does.
          for (const image of document.images) image.loading = "eager";
          await Promise.all([...document.images].map((image) => image.decode()));
        });
        await page.screenshot({ path: join(folder, `${name}-${width}.png`), fullPage: true });
      }
    }),
  );
} finally {
  await browser?.close();
  server.kill();
}
