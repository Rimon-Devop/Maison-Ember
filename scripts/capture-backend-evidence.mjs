// Screenshots of the connected account and staff pages. Needs the local backend, freshly reset, and
// the build made by scripts/test-backend-ui.mjs. Usage: node scripts/capture-backend-evidence.mjs <folder> <accounts|content>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [folder, group] = process.argv.slice(2);
if (!folder || !["accounts", "content"].includes(group))
  throw new Error("Pass a folder and a group");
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
  if (group === "accounts") await accounts(page, capture);
  if (group === "content") await content(page, capture);
} finally {
  await browser?.close();
  server.kill();
}

async function startDemo(page) {
  await page.goto(`${origin}/admin/access/`);
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await page.getByText("Open today").waitFor();
}

async function accounts(page, capture) {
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
}

async function content(page, capture) {
  for (const [name, route] of [
    ["menu", "/menu/"],
    ["home", "/"],
    ["contact", "/contact/"],
  ]) {
    await page.goto(origin + route, { waitUntil: "networkidle" });
    await capture(name);
  }
  await startDemo(page);
  await page.goto(`${origin}/admin/menu/`);
  await page.getByRole("button", { name: "Mark sold out Hearth bread" }).click();
  await page.getByText("Hearth bread is sold out.").waitFor();
  await capture("staff-menu");
  await page.getByRole("button", { name: "Edit Dry-aged beef ribeye" }).click();
  await page.getByLabel("Price, £").fill("49.50");
  await capture("staff-dish");
  await page.getByRole("button", { name: "Save to the draft" }).click();
  await page.getByText("Dry-aged beef ribeye saved to the draft.").waitFor();
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await page.getByText("Published.", { exact: true }).waitFor();
  await page.goto(`${origin}/admin/cms/`);
  await page.getByLabel("Main heading", { exact: true }).waitFor();
  await capture("staff-website");
  await page.getByRole("button", { name: "Contact and questions" }).click();
  await page.getByLabel("Entry 1, heading").waitFor();
  await capture("staff-website-questions");
  await page.goto(`${origin}/admin/activity/`);
  await page.getByText("Menu: version 2 published").waitFor();
  await capture("staff-changes");
}
