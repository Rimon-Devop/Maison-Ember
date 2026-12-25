import { randomBytes } from "node:crypto";
import type { Client } from "pg";
import sharp from "sharp";
import { hire, locationId, newPerson, openDatabase, type Person } from "../integration/support";
import { checkPage, enterStaffArea, expect, open, startDemo, test } from "./support";

let db: Client;
test.beforeAll(async () => void (db = await openDatabase()));
test.afterAll(() => db.end());

/** A second step is typed on screen in restaurants.spec.ts. Content editors do not need one. */
async function editor(): Promise<Person> {
  const person = await newPerson("content");
  await hire(db, person, "content", "amsterdam");
  return person;
}

test("a dish edit reaches guests only after publishing, and can be undone", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const guest = await (await browser.newContext()).newPage();
  const row = guest.getByRole("listitem").filter({ hasText: "Hearth bread" });
  const visit = async () => {
    await guest.goto("menu/amsterdam/");
    await guest.waitForLoadState("networkidle");
  };
  await visit();
  await expect(row).toContainText("€8.50");

  await enterStaffArea(page, await editor());
  await open(page, "Menu");
  await expect(page.getByRole("heading", { name: "Menu, Amsterdam" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish the draft" })).toBeDisabled();
  await page.getByRole("button", { name: "Edit Hearth bread" }).click();
  const form = page.getByRole("form", { name: "Edit Hearth bread" });
  await form.getByLabel("Price, €").fill("nine");
  await form.getByRole("button", { name: "Save to the draft" }).click();
  await expect(form.getByLabel("Price, €")).toHaveAttribute("aria-invalid", "true");
  await form.getByLabel("Price, €").fill("9,25");
  await form.getByLabel("Description").fill('<b onclick="alert(1)">Butter</b>');
  await form.getByLabel("sesame").check();
  // A changed list always has to be checked again.
  await expect(form.getByLabel("I checked this list against the recipe")).not.toBeChecked();
  await checkPage(page);
  await form.getByRole("button", { name: "Save to the draft" }).click();
  await expect(page.getByText("Hearth bread saved to the draft.")).toBeVisible();
  await visit();
  await expect(row).toContainText("€8.50");

  await page.getByRole("button", { name: "Publish the draft" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  await visit();
  await expect(row).toContainText("€9.25");
  // Markup is shown as the text it is.
  await expect(row).toContainText('<b onclick="alert(1)">Butter</b>');
  await expect(row).toContainText("Allergens not verified, ask staff");
  await guest.getByText("Diet and allergens").click();
  await guest.getByLabel("milk").check();
  await expect(row).toBeHidden();

  await page.getByRole("button", { name: "Mark sold out Hearth bread" }).click();
  await expect(page.getByText("Hearth bread is sold out.")).toBeVisible();
  await visit();
  await expect(row).toContainText("Not available");
  await page.getByRole("button", { name: "Back on the menu Hearth bread" }).click();
  await expect(page.getByText("Hearth bread is available.")).toBeVisible();

  await page.getByRole("button", { name: "Restore version 1", exact: true }).click();
  await page.getByRole("button", { name: "Publish version 1", exact: true }).click();
  await expect(page.getByText("Version 1 is published again.")).toBeVisible();
  await visit();
  await expect(row).toContainText("€8.50");
  await guest.context().close();
});

test("page text and an announcement go live, and the page keeps its old text during an outage", async ({
  page,
  browser,
}) => {
  await enterStaffArea(page, await editor(), "admin/cms/");
  await page.getByRole("button", { name: "Every page" }).click();
  const note = `Closed on 5 January ${randomBytes(3).toString("hex")}`;
  await page.getByLabel("Announcement").fill(note);
  await expect(page.getByRole("button", { name: "Publish the draft" })).toBeDisabled();
  await page.getByRole("button", { name: "Save the draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();

  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto("experience/");
  await expect(guest.getByText(note)).toBeVisible();
  await checkPage(guest);
  await context.route("**/rest/v1/**", (route) => route.abort());
  await guest.goto("menu/paris/");
  await expect(guest.getByText("We could not load the latest menu")).toBeVisible();
  await expect(guest.getByText("€18.00")).toBeVisible();
  await expect(guest.getByText(note)).toBeHidden();
  await context.close();

  await page.getByLabel("Announcement").fill("");
  await page.getByRole("button", { name: "Save the draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
});

test("an uploaded photograph waits for approval, then can be placed", async ({ page }) => {
  await enterStaffArea(page, await editor(), "admin/cms/");
  const picture = await sharp({
    create: { width: 2400, height: 1600, channels: 3, background: "#7a4a2a" },
  })
    .png()
    .toBuffer();
  const form = page.getByRole("form", { name: "Upload a photograph" });
  const name = `Brown wall ${randomBytes(3).toString("hex")}`;
  await form.getByLabel("What it shows").fill(name);
  await form.getByLabel("Who made it and who allowed its use").fill("Made for a test");
  await form.getByLabel("Picture").setInputFiles({
    name: "wall.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a picture"),
  });
  await form.getByRole("button", { name: "Upload" }).click();
  await expect(form.getByText("Choose a picture file")).toBeVisible();
  await form
    .getByLabel("Picture")
    .setInputFiles({ name: "wall.png", mimeType: "image/png", buffer: picture });
  await form.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText("Uploaded. An owner has to approve it.")).toBeVisible();
  await expect(page.getByLabel("Main photograph").getByRole("option", { name })).toHaveCount(0);
  await page.getByText(/^Show all \d+ photographs$/).click();
  await expect(page.getByAltText(name)).toBeVisible();
  await expect(page.getByRole("button", { name: `Approve ${name}` })).toHaveCount(0);
  await checkPage(page);

  const { rows } = await db.query(
    "update app.media_assets set status = 'approved' where alt = $1 returning width, height",
    [name],
  );
  expect(rows).toEqual([{ width: 1600, height: 1067 }]);
  await page.reload();
  await page.getByRole("button", { name: "Private dining" }).click();
  await page.getByLabel("Top photograph").selectOption({ label: name });
  await page.getByRole("button", { name: "Save the draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  await page.goto("private-dining/");
  await expect(page.getByAltText(name)).toBeVisible();
  await db.query(
    `update app.documents d set published_number = 1, draft = v.content from app.document_versions v
     where v.document_id = d.id and v.number = 1 and d.key = 'private-dining'
       and d.org_id = (select id from app.organizations where kind = 'portfolio')`,
  );
});

test("a demo visitor adds a dish with a choice and starts a menu from another city", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await startDemo(page);
  await open(page, "Menu");
  await page.getByRole("button", { name: "Add a dish to Sides" }).click();
  const form = page.getByRole("form", { name: "Add a dish" });
  await form.getByRole("button", { name: "Save to the draft" }).click();
  await expect(form.getByLabel("Name", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await form.getByLabel("Name", { exact: true }).fill("Smoked onions");
  await form.getByLabel("Kitchen code").fill("v04");
  await form.getByLabel("Price, £").fill("7.50");
  await form.getByRole("button", { name: "Add a choice" }).click();
  await form.getByLabel("Choice 1, name").fill("Sauce");
  await form.getByLabel("Option 1").fill("Brown butter");
  await form.getByRole("button", { name: "Add an option" }).click();
  await form.getByLabel("Option 2").fill("Truffle");
  await form.getByLabel("Extra, £").nth(1).fill("3");
  await form.getByRole("button", { name: "Save to the draft" }).click();
  await expect(page.getByText("Smoked onions saved to the draft.")).toBeVisible();
  await page.getByText("See the draft as guests would").click();
  await expect(page.getByText("Sauce: Brown butter, Truffle (£3.00 more)")).toBeVisible();
  await checkPage(page);
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();

  await page.getByLabel("Menu to copy").selectOption({ label: "Paris" });
  await expect(page.getByText("prices stay empty")).toBeVisible();
  await page.getByRole("button", { name: "Replace the draft" }).click();
  await expect(page.getByText("The draft now holds the Paris menu.")).toBeVisible();
  await expect(page.getByText("Give every dish a price")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish the draft" })).toBeDisabled();
  await open(page, "Changes");
  await expect(page.getByText("Menu: version 2 published")).toBeVisible();
  // The real menu is untouched.
  await page.goto("menu/");
  await expect(page.getByText("19 items on the menu")).toBeVisible();
  await expect(page.getByText("Smoked onions")).toHaveCount(0);
});

test("a restaurant added after the build gets a working menu page and QR card", async ({
  page,
}) => {
  const slug = `porto-${randomBytes(4).toString("hex")}`;
  const { rows } = await db.query(
    `insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, intro,
       access_note, published, first_published_at)
     select org_id, $1, 'River Ember', 'Porto', 'EUR', 'Europe/Lisbon', 'pt-PT', 'A room.',
       'Step-free.', true, now() from app.locations where id = $2 returning id`,
    [slug, await locationId(db, "paris")],
  );
  await page.goto(`menu/restaurant/?slug=${slug}`);
  await expect(page.getByText("Porto has not published a menu yet.")).toBeVisible();
  await db.query(
    `select private.install_document(l.org_id, l.id, 'menu', 'menu', 'en', private.without_ids(v.content))
     from app.locations l, app.documents d join app.document_versions v
       on v.document_id = d.id and v.number = 1
     where l.id = $1 and d.location_id = $2`,
    [rows[0].id, await locationId(db, "paris")],
  );
  await page.goto(`location/?slug=${slug}`);
  await page.getByRole("link", { name: "See the Porto menu" }).click();
  await expect(page.getByText("River Ember, Porto. Prices in euros.")).toBeVisible();
  await checkPage(page);
  await page.getByRole("link", { name: "QR card" }).click();
  await expect(page.getByText(`menu/restaurant/?slug=${slug}`)).toBeVisible();
  await db.query("update app.locations set published = false, archived_at = now() where id = $1", [
    rows[0].id,
  ]);
});
