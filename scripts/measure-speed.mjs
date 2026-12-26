// Measures the built site in Chromium with a slow phone profile. These are lab numbers from one
// computer, not field data. Usage: node scripts/measure-speed.mjs   (after npm run build)
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";

const origin = `http://127.0.0.1:4173${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
const PAGES = [
  "/",
  "/menu/",
  "/locations/",
  "/gallery/",
  "/reservations/",
  "/order/",
  "/admin/access/",
];
const RUNS = 3;
const server = spawn(process.execPath, ["scripts/serve-export.mjs", "--port", "4173"]);
let browser;
const middle = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const kb = (bytes) => Math.round(bytes / 1024);
let slow = false;
try {
  await new Promise((ready, fail) => {
    server.stdout.once("data", ready);
    server.once("exit", (code) => fail(new Error(`Local server stopped with code ${code}`)));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  console.log(
    "| Page | Largest content (s) | Layout shift | Longest reply to a tap (ms) | Script (KB) | Images (KB) | Fonts (KB) |",
  );
  console.log("|---|---|---|---|---|---|---|");
  for (const path of PAGES) {
    const runs = [];
    for (let run = 0; run < RUNS; run += 1) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const client = await context.newCDPSession(page);
      await client.send("Network.enable");
      // Lighthouse's "slow 4G": 1.6 Mbit/s, 150 ms, and a processor four times slower.
      await client.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 200_000,
        uploadThroughput: 93_750,
      });
      await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const sizes = { Script: 0, Image: 0, Font: 0 };
      const kinds = new Map();
      client.on("Network.responseReceived", (event) => kinds.set(event.requestId, event.type));
      client.on("Network.loadingFinished", (event) => {
        const kind = kinds.get(event.requestId);
        if (kind in sizes) sizes[kind] += event.encodedDataLength;
      });
      await page.addInitScript(() => {
        window.seen = { lcp: 0, cls: 0, tap: 0 };
        const watch = (type, use, more = {}) =>
          new PerformanceObserver((list) => list.getEntries().forEach(use)).observe({
            type,
            buffered: true,
            ...more,
          });
        watch("largest-contentful-paint", (entry) => (window.seen.lcp = entry.startTime));
        watch("layout-shift", (entry) => {
          if (!entry.hadRecentInput) window.seen.cls += entry.value;
        });
        watch(
          "event",
          (entry) => {
            if (entry.interactionId) window.seen.tap = Math.max(window.seen.tap, entry.duration);
          },
          { durationThreshold: 16 },
        );
      });
      await page.goto(origin + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      const { lcp } = await page.evaluate(() => window.seen);
      const control = page.locator("header button:visible, main button:visible").first();
      if (await control.isVisible()) await control.tap();
      await page.waitForTimeout(400);
      runs.push({ ...(await page.evaluate(() => window.seen)), lcp, ...sizes });
      await context.close();
    }
    const of = (key) => middle(runs.map((run) => run[key]));
    if (of("lcp") > 2500 || of("cls") > 0.1 || of("tap") > 200) slow = true;
    console.log(
      `| ${path} | ${(of("lcp") / 1000).toFixed(2)} | ${of("cls").toFixed(3)} | ${of("tap") || "-"} | ${kb(of("Script"))} | ${kb(of("Image"))} | ${kb(of("Font"))} |`,
    );
  }
} finally {
  await browser?.close();
  server.kill();
}
if (slow) {
  console.log("At least one page misses the target: 2.5 s, 0.1 or 200 ms.");
  process.exit(1);
}
