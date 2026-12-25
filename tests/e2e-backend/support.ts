import AxeBuilder from "@axe-core/playwright";
import { fromAddress, newAddress, type Person, totp } from "../integration/support";
import { expect, test as base, type Page } from "@playwright/test";

const MAIL = "http://127.0.0.1:54324";

/** Every page must work without a console error, which includes script policy violations. */
export function watch(page: Page): string[] {
  const list: string[] = [];
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    // Refused requests are expected in the tests that cause them.
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) {
      list.push(message.text());
    }
  });
  return list;
}
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, run) => {
    const errors = watch(page);
    await run(page);
    expect(errors).toEqual([]);
  },
});

/** The page fits the window and has no automatically detectable accessibility fault. */
export async function checkPage(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((item) => `${item.id}: ${item.nodes[0]?.target}`)).toEqual([]);
}

export async function linkFor(email: string, subject: string): Promise<string> {
  let html = "";
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}" subject:"${subject}"`);
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${query}`)).json();
    const id = found.messages[0].ID;
    html = (await (await fetch(`${MAIL}/api/v1/message/${id}`)).json()).HTML;
  }).toPass();
  return (/href="([^"]+)"/.exec(html)?.[1] ?? "").replaceAll("&amp;", "&");
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("account/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Each demo visitor comes from its own address, because one address may start three an hour. */
export async function startDemo(page: Page) {
  const address = newAddress();
  await page.route("**/rpc/start_demo", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
  await page.goto("admin/access/");
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await expect(page.getByRole("heading", { name: "London overview" })).toBeVisible();
}

export async function open(page: Page, section: string) {
  const menu = page.getByText("Staff sections", { exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: section, exact: true }).click();
}
export { expect };

export async function enterStaffArea(page: Page, person: Person, route = "admin/access/") {
  await signIn(page, person.email, person.password);
  await expect(page.getByText(`Signed in as ${person.email}`)).toBeVisible();
  await page.goto(route);
}

/** Sets up the authenticator app on screen and returns its key. */
export async function setUpApp(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Set up the app" }).click();
  await expect(page.getByAltText("QR code for your authenticator app")).toBeVisible();
  const key = await page.getByText("Type this key into the app").locator("span").innerText();
  await page.getByLabel("Six-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: /overview$/ })).toBeVisible();
  return key;
}
