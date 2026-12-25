import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import type { Client } from "pg";
import {
  hire,
  locationId,
  newPerson,
  openDatabase,
  type Person,
  rpc,
  totp,
} from "../integration/support";
import { checkPage, expect, linkFor, open, signIn, startDemo, test, watch } from "./support";

let db: Client;
test.beforeAll(async () => {
  db = await openDatabase();
});
test.afterAll(() => db.end());

async function enterStaffArea(page: Page, person: Person, route = "admin/access/") {
  await signIn(page, person.email, person.password);
  await expect(page.getByText(`Signed in as ${person.email}`)).toBeVisible();
  await page.goto(route);
}

/** Sets up the authenticator app on screen and returns its key. */
async function setUpApp(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Set up the app" }).click();
  await expect(page.getByAltText("QR code for your authenticator app")).toBeVisible();
  const key = await page.getByText("Type this key into the app").locator("span").innerText();
  await page.getByLabel("Six-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "London overview" })).toBeVisible();
  return key;
}

test("an owner adds a restaurant, publishes it and takes it off again", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await newPerson("owner");
  await hire(db, owner, "owner", "london", false, false);
  await enterStaffArea(page, owner);
  // No staff data loads before the second step.
  await expect(page.getByRole("heading", { name: "Protect your account first" })).toBeVisible();
  await expect(page.getByLabel("Restaurant")).toBeHidden();
  await setUpApp(page);

  await open(page, "All restaurants");
  await page.getByRole("button", { name: "Add restaurant" }).click();
  await expect(page.getByLabel("Restaurant name")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Restaurant name").fill("Harbour Ember");
  await page.getByLabel("City").fill("Lisbon");
  await page.getByLabel("Web address").focus();
  await expect(page.getByLabel("Web address")).toHaveValue("lisbon");
  // Addresses are never reused, so each run needs its own.
  const slug = `lisbon-${randomBytes(4).toString("hex")}`;
  await page.getByLabel("Web address").fill(slug);
  await page.getByLabel("Time zone").selectOption("Europe/Lisbon");
  await page.getByLabel("Date and number format").selectOption("pt-PT");
  await page.getByRole("button", { name: "Add restaurant" }).click();

  // A draft lists what is missing and cannot be published.
  await expect(page.getByRole("heading", { name: "Lisbon, Harbour Ember" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();
  await expect(page.getByText("Set the opening hours")).toBeVisible();
  await page.goto(`location/?slug=${slug}`);
  await expect(page.getByText("does not match a restaurant that is open to guests")).toBeVisible();
  await page.goto("admin/settings/");
  await expect(page.getByLabel("Restaurant", { exact: true })).toHaveValue(slug);

  await page.getByLabel("Introduction").fill("A tiled room above the harbour.");
  await page.getByLabel("Access").fill("One step at the entrance.");
  await page.getByLabel("Largest party online").fill("99");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByLabel("Largest party online")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Details saved.")).toBeHidden();
  await page.getByLabel("Largest party online").fill("6");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved.")).toBeVisible();

  await page.getByRole("button", { name: "Add service on Friday" }).click();
  await page.getByRole("button", { name: "Add service on Friday" }).click();
  await page.getByLabel("Friday opens").nth(1).fill("18:00");
  await page.getByLabel("Friday closes").nth(1).fill("23:00");
  await page.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /overlap/i })).toBeVisible();
  await page.getByLabel("Friday opens").nth(1).fill("12:00");
  await page.getByLabel("Friday closes").nth(1).fill("15:00");
  await page.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("Hours saved.")).toBeVisible();

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Guests can see this restaurant.")).toBeVisible();
  await expect(page.getByLabel("Currency")).toBeDisabled();

  // A guest without an account opens the link directly and refreshes it.
  const guest = await (await browser.newContext()).newPage();
  const errors = watch(guest);
  await guest.goto(`location/?slug=${slug}`);
  for (const again of [true, false]) {
    await expect(guest.getByRole("heading", { name: "Lisbon", level: 1 })).toBeVisible();
    await expect(guest.getByText("Friday, 12:00 to 15:00 and 17:30 to 22:30.")).toBeVisible();
    await expect(guest.getByText("online booking for this restaurant are not")).toBeVisible();
    await expect(guest.getByRole("link", { name: "Reserve in Lisbon" })).toBeHidden();
    if (again) await guest.reload();
  }
  await checkPage(guest);
  await guest.goto("locations/");
  await expect(guest.getByRole("heading", { level: 2 })).toContainText([
    "London",
    "Paris",
    "Amsterdam",
    "Lisbon",
  ]);
  await checkPage(guest);

  await page.getByRole("button", { name: "Take off the public site" }).click();
  await expect(page.getByText("Only staff can see this restaurant.")).toBeVisible();
  await guest.goto(`location/?slug=${slug}`);
  await expect(guest.getByText("does not match a restaurant that is open to guests")).toBeVisible();
  expect(errors).toEqual([]);
  await guest.context().close();

  await open(page, "All restaurants");
  await page.getByRole("button", { name: "Archive Lisbon" }).click();
  await expect(page.getByText("Lisbon is archived.")).toBeVisible();
  await expect(page.getByLabel("Restaurant", { exact: true }).locator("option")).not.toContainText([
    "Lisbon",
  ]);
  await page.getByRole("button", { name: "Restore Lisbon" }).click();
  await expect(page.getByText("Lisbon is back as a draft.")).toBeVisible();
  await page.getByRole("button", { name: "Archive Lisbon" }).click();
  await expect(page.getByText("Lisbon is archived.")).toBeVisible();
});

test("a manager invites a colleague, who joins and then loses access", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const manager = await newPerson("manager");
  await hire(db, manager, "manager", "london", false, false);
  await enterStaffArea(page, manager);
  await setUpApp(page);
  // A manager works at one restaurant and does not see the owner's tools.
  await expect(page.getByLabel("Restaurant", { exact: true }).locator("option")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "All restaurants" })).toBeHidden();
  await page.goto("admin/locations/");
  await expect(page.getByText("Only an owner can manage every restaurant.")).toBeVisible();

  const host = await newPerson("host");
  const other = await newPerson("other");
  await open(page, "Staff");
  await expect(page.getByLabel("Role", { exact: true }).locator("option")).not.toContainText([
    "Manager",
  ]);
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Noa Lind");
  await page.getByLabel("Email").fill(host.email);
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await expect(page.getByText("The link for Noa Lind is ready.")).toBeVisible();
  const link = await page.getByLabel("Invitation link").inputValue();
  await expect(
    page.getByRole("button", { name: "Withdraw the invitation for Noa Lind" }),
  ).toBeVisible();

  const colleague = await (await browser.newContext()).newPage();
  const errors = watch(colleague);
  // Someone else who gets hold of the link cannot use it.
  await signIn(colleague, other.email, other.password);
  await expect(colleague.getByText(`Signed in as ${other.email}`)).toBeVisible();
  await colleague.goto(link);
  await expect(colleague).toHaveURL(/\/auth\/invite\/$/);
  await expect(colleague.getByText("made for another email address")).toBeVisible();
  await expect(colleague.getByRole("button", { name: "Accept" })).toBeHidden();
  await colleague.getByRole("button", { name: "Sign out" }).click();
  await expect(colleague.getByRole("heading", { name: "Sign in first" })).toBeVisible();

  await signIn(colleague, host.email, host.password);
  await expect(colleague.getByText(`Signed in as ${host.email}`)).toBeVisible();
  await colleague.goto(link);
  await expect(colleague.getByText("Your role will be host.")).toBeVisible();
  await colleague.getByRole("button", { name: "Accept" }).click();
  await colleague.getByRole("link", { name: "Go to the staff area" }).click();
  await expect(colleague.getByRole("heading", { name: "Host permissions" })).toBeVisible();
  await open(colleague, "Restaurant settings");
  await expect(colleague.getByText("Your role can read these.")).toBeVisible();
  await expect(colleague.getByRole("button", { name: /Save/ })).toBeHidden();

  // The link works once.
  await colleague.goto("about:blank");
  await colleague.goto(link);
  await expect(colleague.getByText("This invitation is not open")).toBeVisible();
  await colleague.goto("admin/settings/");
  await expect(colleague.getByText("Your role can read these.")).toBeVisible();

  // The manager removes the host, whose open page then loses its access.
  await page.reload();
  await page.getByLabel("Role of Noa Lind", { exact: true }).selectOption("leave-here");
  await page.getByRole("button", { name: "Save role of Noa Lind" }).click();
  await expect(page.getByText("Noa Lind no longer works at Ember House.")).toBeVisible();
  await colleague.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(colleague.getByText("Your account has no staff access.")).toBeVisible();
  await expect(colleague.getByText("Your role can read these.")).toBeHidden();
  expect(errors).toEqual([]);
  await colleague.context().close();
});

test("a manager who loses the role cannot save from a page left open", async ({ page }) => {
  const manager = await newPerson("manager");
  const membership = await hire(db, manager, "manager", "paris", false, false);
  await enterStaffArea(page, manager, "admin/settings/");
  await page.getByRole("button", { name: "Set up the app" }).click();
  const key = await page.getByText("Type this key into the app").locator("span").innerText();
  await page.getByLabel("Six-digit code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code is not right.")).toBeVisible();
  await page.getByLabel("Six-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Introduction")).toBeVisible();

  await db.query("update app.location_memberships set role = 'host' where membership_id = $1", [
    membership,
  ]);
  await page.getByLabel("Introduction").fill("Written after the role was taken away.");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Your role can read these.")).toBeVisible();
  await expect(page.getByText("Written after the role was taken away.")).toBeHidden();
  const { rows } = await db.query("select intro from app.locations where id = $1", [
    await locationId(db, "paris"),
  ]);
  expect(rows[0].intro).not.toContain("Written after");

  // The next sign-in asks for a code, and an email link alone cannot replace the password.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Try it as a visitor")).toBeVisible();
  await enterStaffArea(page, manager);
  await expect(page.getByRole("heading", { name: "Enter the code from your app" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Try it as a visitor")).toBeVisible();
  await page.goto("account/reset/");
  await page.getByLabel("Email").fill(manager.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If this address has an account/)).toBeVisible();
  await page.goto(await linkFor(manager.email, "Choose a new Maison Ember password"));
  await page.getByLabel("New password", { exact: true }).fill(`new-${manager.password}`);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Enter the code from your authenticator app")).toBeVisible();
  await page.getByLabel("Six-digit code").fill(totp(key));
  await page.getByLabel("New password", { exact: true }).fill(`new-${manager.password}`);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed")).toBeVisible();
});

test("two demos stay apart, and restaurants do not mix", async ({ page, browser }) => {
  await startDemo(page);
  const second = await (await browser.newContext()).newPage();
  const errors = watch(second);
  await startDemo(second);

  await open(page, "Restaurant settings");
  await page.getByLabel("Introduction").fill("Only in the first demo.");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved.")).toBeVisible();

  // Another restaurant shows its own text and money, and coming back shows the saved text.
  await expect(page.getByText(/£1,234\.50/)).toBeVisible();
  await page.getByLabel("Restaurant", { exact: true }).selectOption("paris");
  await expect(page.getByRole("heading", { name: "Paris, Atelier Ember" })).toBeVisible();
  await expect(page.getByLabel("Introduction")).toHaveValue(/old plaster/);
  await expect(page.getByText(/1\s234,50\s€/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Paris, Atelier Ember" })).toBeVisible();
  await page.getByLabel("Restaurant", { exact: true }).selectOption("london");
  await expect(page.getByLabel("Introduction")).toHaveValue("Only in the first demo.");

  // The record shows twenty changes at a time and reaches the first one.
  await open(page, "Restaurant settings");
  for (let i = 1; i <= 20; i += 1) {
    await page.getByLabel("Days bookable ahead").fill(String(20 + i));
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Details saved.")).toBeVisible();
  }
  await open(page, "Changes");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(20);
  await page.getByRole("button", { name: "Show older changes" }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(21);
  await expect(page.getByRole("button", { name: "Show older changes" })).toBeHidden();

  await open(second, "Restaurant settings");
  await expect(second.getByLabel("Introduction")).toHaveValue(/Forty-four seats/);

  // Demo changes never reach the public site.
  await second.goto("location/london/");
  await expect(second.getByText(/Forty-four seats/)).toBeVisible();
  await second.goto("admin/access/");

  await open(page, "Staff");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Invented Person");
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Email").fill("invented@example.invalid");
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await expect(page.getByText("This is a demo link.")).toBeVisible();

  for (const each of [page, second]) {
    await each.getByRole("button", { name: "End demo" }).click();
    await expect(each.getByText("Try it as a visitor")).toBeVisible();
  }
  expect(errors).toEqual([]);
  await second.context().close();
});

test("two people editing one restaurant do not overwrite each other", async ({ page }) => {
  const manager = await newPerson("manager");
  await hire(db, manager, "manager", "amsterdam", false, false);
  const colleague = await newPerson("colleague");
  await hire(db, colleague, "manager", "amsterdam");
  await enterStaffArea(page, manager, "admin/settings/");
  await page.getByRole("button", { name: "Set up the app" }).click();
  const key = await page.getByText("Type this key into the app").locator("span").innerText();
  await page.getByLabel("Six-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Introduction")).toBeVisible();

  const id = await locationId(db, "amsterdam");
  const [now] = (await rpc("get_location", colleague.token, { p_location_id: id })).body;
  const theirs = await rpc("save_location_details", colleague.token, {
    p_location_id: id,
    p_version: now.version,
    p_intro: "Saved by a colleague.",
    p_access_note: now.access_note,
    p_booking_window_days: now.booking_window_days,
    p_min_notice_minutes: now.min_notice_minutes,
    p_max_party: now.max_party,
  });
  expect(theirs.status).toBeLessThan(300);

  await page.getByLabel("Access").fill("Older text.");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved.")).toBeHidden();
  await page.getByRole("button", { name: "Load the latest version" }).click();
  await expect(page.getByLabel("Introduction")).toHaveValue("Saved by a colleague.");
  await page.getByLabel("Introduction").fill(now.intro);
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved.")).toBeVisible();
});

test("public pages keep the built details when the backend is down", async ({ page }) => {
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.goto("location/paris/");
  await expect(page.getByText("We could not load the latest details.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Paris", level: 1 })).toBeVisible();
  await page.goto("locations/");
  await expect(page.getByText("We could not load the latest details.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Amsterdam" })).toBeVisible();
  await page.goto("location/?slug=lisbon");
  await expect(page.getByText("We could not check this link just now.")).toBeVisible();
});

test("the staff area reports an outage without losing what was typed", async ({ page }) => {
  await startDemo(page);
  await open(page, "Restaurant settings");
  await page.getByLabel("Introduction").fill("Not sent yet.");
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText(/did not answer as expected/).first()).toBeVisible();
  await expect(page.getByText("Details saved.")).toBeHidden();
  await expect(page.getByLabel("Introduction")).toHaveValue("Not sent yet.");
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Details saved.")).toBeVisible();
  await page.getByRole("button", { name: "End demo" }).click();
  await expect(page.getByText("Try it as a visitor")).toBeVisible();
});

test("staff pages fit and pass axe from 320 to 1920px", async ({ page }) => {
  test.setTimeout(120_000);
  await startDemo(page);
  for (const [route, ready] of [
    ["admin/access/", "Open today"],
    ["admin/locations/", "Ember House"],
    ["admin/settings/", "Opening hours"],
    ["admin/staff/", "Tomas Rell"],
    ["admin/activity/", "Record of changes"],
  ] as const) {
    await page.goto(route);
    await expect(page.getByRole("main").getByText(ready, { exact: true }).first()).toBeVisible();
    for (const width of [320, 390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
  }
  await page.getByRole("button", { name: "End demo" }).click();
  await expect(page.getByText("Try it as a visitor")).toBeVisible();
});
