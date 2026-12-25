// Screenshots of the connected account and staff pages. Needs the local backend, freshly reset, and
// the build made by scripts/test-backend-ui.mjs. Usage: node scripts/capture-backend-evidence.mjs <folder>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const folder = process.argv[2];
if (!folder) throw new Error("Pass the output folder");
mkdirSync(folder, { recursive: true });

// The Auth settings expect this port.
const origin = `http://127.0.0.1:4173${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
const server = spawn(process.execPath, ["scripts/serve-export.mjs", "--port", "4173"]);
const sizes = { 320: 700, 390: 844, 768: 1024, 1440: 900, 1920: 1080 };
let browser;
try {
  await new Promise((ready, fail) => {
    server.stdout.once("data", ready);
    server.stderr.pipe(process.stderr);
    server.once("exit", (code) => fail(new Error(`Local server stopped with code ${code}`)));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const capture = async (name) => {
    for (const [width, height] of Object.entries(sizes)) {
      await page.setViewportSize({ width: Number(width), height });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(folder, `${name}-${width}.png`), fullPage: true });
    }
  };
  for (const [name, route, heading] of [
    ["account", "/account/", "Sign in"],
    ["register", "/account/register/", "Your sign-in details"],
    ["reset", "/account/reset/", "Where should we send the link?"],
    ["invitation", "/auth/invite/", "This link is not complete"],
    ["staff-start", "/admin/access/", "Try it as a visitor"],
  ]) {
    await page.goto(origin + route);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    await capture(name);
  }
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await page.getByText("Open today").waitFor();
  await capture("staff-overview");
  await page.goto(`${origin}/admin/settings/`);
  await page.getByLabel("Introduction").waitFor();
  await capture("staff-settings");
  await page.goto(`${origin}/admin/locations/`);
  await page.getByText("3 published").waitFor();
  await capture("staff-restaurants");
  await page.goto(`${origin}/admin/staff/`);
  await page.getByLabel("Name").fill("Noa Lind");
  await page.getByLabel("Email").fill("noa.lind@example.invalid");
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await page.getByText("The link for Noa Lind is ready.").waitFor();
  await page.getByRole("button", { name: "Invite another" }).click();
  await page.getByLabel("Role of Tomas Rell", { exact: true }).selectOption("server");
  await page.getByRole("button", { name: "Save role of Tomas Rell" }).click();
  await page.getByText("Tomas Rell is now server.").waitFor();
  await capture("staff-people");
  await page.goto(`${origin}/admin/activity/`);
  await page.getByText("Tomas Rell changed from host to server").waitFor();
  await capture("staff-changes");
  await page.goto(`${origin}/admin/access/`);
  await page.getByLabel("See London as").selectOption("kitchen");
  await page.getByRole("button", { name: "Switch role" }).click();
  await page.getByRole("heading", { name: "Kitchen permissions" }).waitFor();
  await capture("staff-kitchen");
  await page.getByRole("button", { name: "End demo" }).click();
  await page.getByText("Try it as a visitor").waitFor();
  for (const [name, route] of [
    ["locations", "/locations/"],
    ["location-paris", "/location/paris/"],
  ]) {
    await page.goto(origin + route);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await capture(name);
  }
} finally {
  await browser?.close();
  server.kill();
}
