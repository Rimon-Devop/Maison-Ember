import { randomUUID } from "node:crypto";
import { newEmail as emailFor } from "../integration/support";
import { checkPage, expect, linkFor, open, signIn, startDemo, test } from "./support";

const newEmail = () => emailFor("guest");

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
  await expect(page.getByRole("link", { name: "Restaurant settings" })).toBeHidden();
  await page.goto("account/");

  await page.getByLabel("Name", { exact: true }).fill(`Ada <img src=x onerror=alert(1)>`);
  await page.getByRole("button", { name: "Save your details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Ada <img src=x onerror=alert(1)>",
  );
  await page.getByLabel("Name", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Save your details" }).click();
  await expect(page.getByText("Enter a name of up to 80 characters.")).toBeVisible();
  await expect(page.getByText("Saved.", { exact: true })).toBeHidden();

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
  await startDemo(page);
  await expect(page.getByText("200 changes left")).toBeVisible();

  // A role change is saved, recorded and still there after a reload.
  await open(page, "Staff");
  await page.getByLabel("Role of Tomas Rell", { exact: true }).selectOption("server");
  await page.getByRole("button", { name: "Save role of Tomas Rell" }).click();
  await expect(page.getByText("Tomas Rell is now server.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Role of Tomas Rell", { exact: true })).toHaveValue("server");
  await open(page, "Changes");
  await expect(page.getByText("Tomas Rell changed from host to server")).toBeVisible();
  await open(page, "Overview");
  await expect(page.getByText("199 changes left")).toBeVisible();

  // The kitchen role loses the staff list, in the menu and by address.
  await page.getByLabel("See London as").selectOption("kitchen");
  await page.getByRole("button", { name: "Switch role" }).click();
  await expect(page.getByRole("heading", { name: "Kitchen permissions" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff", exact: true })).toBeHidden();
  await expect(page.getByLabel("Restaurant").locator("option")).toHaveCount(1);
  await page.goto("admin/staff/");
  await expect(page.getByText("Only owners and managers can see")).toBeVisible();
  await expect(page.getByText("Tomas Rell")).toBeHidden();

  await open(page, "Overview");
  await page.getByRole("button", { name: "Restore the starting data" }).click();
  await expect(page.getByRole("heading", { name: "Owner permissions" })).toBeVisible();
  await open(page, "Staff");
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
  await expect(page.getByText("London overview")).toBeHidden();
});

for (const width of [320, 390, 768, 1440]) {
  test(`connected pages fit and pass axe at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, heading] of [
      ["account/", "Sign in"],
      ["account/register/", "Your sign-in details"],
      ["account/reset/", "Where should we send the link?"],
      ["auth/invite/", "This link is not complete"],
      ["admin/access/", "Try it as a visitor"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await checkPage(page);
    }
  });
}
