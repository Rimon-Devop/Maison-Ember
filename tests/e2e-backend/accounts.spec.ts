import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const MAIL = "http://127.0.0.1:54324";
const newEmail = () => `guest-${randomUUID()}@example.invalid`;

/** Every page must work without a console error, which includes script policy violations. */
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (error) => list.push(error.message));
  page.on("console", (message) => {
    // Refused requests are expected in the tests that cause them.
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) {
      list.push(message.text());
    }
  });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function linkFor(email: string, subject: string): Promise<string> {
  let html = "";
  await expect(async () => {
    const query = encodeURIComponent(`to:"${email}" subject:"${subject}"`);
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${query}`)).json();
    const id = found.messages[0].ID;
    html = (await (await fetch(`${MAIL}/api/v1/message/${id}`)).json()).HTML;
  }).toPass();
  return (/href="([^"]+)"/.exec(html)?.[1] ?? "").replaceAll("&amp;", "&");
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("account/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("create an account, confirm it, edit it, sign out, reset the password", async ({ page }) => {
  const email = newEmail();
  const first = randomUUID();
  const second = randomUUID();

  await page.goto("account/register/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password", { exact: true }).fill(first);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/we have sent a link to confirm it/)).toBeVisible();

  await signIn(page, email, first);
  await expect(
    page.getByRole("alert").filter({ hasText: "Confirm your email first" }),
  ).toBeVisible();

  await page.goto(await linkFor(email, "Confirm your Maison Ember account"));
  // The one-time code leaves the address bar before anything else happens.
  await expect(page).toHaveURL(/\/auth\/callback\/$/);
  await page.getByRole("button", { name: "Confirm my account" }).click();
  await page.getByRole("link", { name: "Go to your account" }).click();
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  // A guest account opens nothing in the staff area.
  await page.goto("admin/access/");
  await expect(page.getByText("Your account has no staff access.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Staff", exact: true })).toBeHidden();
  await page.goto("account/");

  await page.getByLabel("Name").fill(`Ada <img src=x onerror=alert(1)>`);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Name")).toHaveValue("Ada <img src=x onerror=alert(1)>");
  await page.getByLabel("Name").fill("   ");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Enter a name of up to 80 characters.")).toBeVisible();
  await expect(page.getByText("Name saved.")).toBeHidden();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Where should we send the link?" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If this address has an account/)).toBeVisible();
  const link = await linkFor(email, "Choose a new Maison Ember password");
  await page.goto(link);
  await page.getByLabel("New password", { exact: true }).fill(first);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Choose a password that differs")).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill(second);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed")).toBeVisible();

  // The used link no longer works.
  await page.goto("about:blank");
  await page.goto(link);
  await page.getByLabel("New password", { exact: true }).fill(randomUUID());
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
});

test("a wrong password gives one plain message", async ({ page }) => {
  await signIn(page, newEmail(), "not-the-password");
  await expect(page.getByText("That email and password do not match an account.")).toBeVisible();
});

test("a broken link says what to do", async ({ page }) => {
  await page.goto("auth/callback/#type=signup&token_hash=<script>");
  await expect(page.getByRole("heading", { name: "This link is not complete" })).toBeVisible();
});

test("a demo runs from start to end", async ({ page }) => {
  await page.goto("admin/access/");
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await expect(page.getByRole("heading", { name: "Staff access, London" })).toBeVisible();
  await expect(page.getByText("200 changes left")).toBeVisible();

  // A role change is saved, listed and still there after a reload.
  await page.getByLabel("Role of Tomas Rell", { exact: true }).selectOption("server");
  await page.getByRole("button", { name: "Save role of Tomas Rell" }).click();
  await expect(page.getByText("Tomas Rell is now server.")).toBeVisible();
  await expect(page.getByText("Tomas Rell changed from host to server")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Role of Tomas Rell", { exact: true })).toHaveValue("server");
  await expect(page.getByText("199 changes left")).toBeVisible();

  // The kitchen role loses the staff list, because the server refuses it.
  await page.getByLabel("See London as").selectOption("kitchen");
  await page.getByRole("button", { name: "Switch role" }).click();
  await expect(page.getByText("Only owners and managers can see")).toBeVisible();
  await expect(page.getByText("Tomas Rell")).toBeHidden();
  await expect(page.getByLabel("Restaurant").locator("option")).toHaveCount(1);

  await page.getByRole("button", { name: "Restore the starting data" }).click();
  await expect(page.getByLabel("Role of Tomas Rell", { exact: true })).toHaveValue("host");

  await page.getByRole("button", { name: "End demo" }).click();
  await expect(page.getByRole("button", { name: "Start a private demo" })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("an unreachable backend is reported and nothing looks saved", async ({ page }) => {
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.goto("admin/access/");
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await expect(page.getByText(/did not answer as expected/).first()).toBeVisible();
  await expect(page.getByText("Staff access, London")).toBeHidden();
});

for (const width of [320, 390, 768, 1440]) {
  test(`connected pages fit and pass axe at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const check = async () => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((item) => `${item.id}: ${item.nodes[0]?.target}`)).toEqual([]);
    };
    for (const [route, heading] of [
      ["account/", "Sign in"],
      ["account/register/", "Your sign-in details"],
      ["account/reset/", "Where should we send the link?"],
      ["admin/access/", "Try it as a visitor"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await check();
    }
    if (width === 390 || width === 1440) {
      await page.getByRole("button", { name: "Start a private demo" }).click();
      await expect(page.getByText("Imogen Vale")).toBeVisible();
      await check();
      await page.getByRole("button", { name: "End demo" }).click();
      await expect(page.getByText("Try it as a visitor")).toBeVisible();
    }
  });
}
