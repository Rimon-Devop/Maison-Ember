import type { Client } from "pg";
import { dayAhead, newRestaurant, retire } from "../integration/booking-support";
import { expectNoEnglish } from "../browser/dutch";
import { fromAddress, hire, newAddress, newPerson, openDatabase } from "../integration/support";
import { checkPage, enterStaffArea, expect, setUpApp, startDemo, test, watch } from "./support";

let db: Client;
test.beforeAll(async () => {
  db = await openDatabase();
});
test.afterAll(async () => {
  await retire(db);
  await db.end();
});

const WIDTHS = [320, 390, 768, 1440, 1920];
/** The job runs every minute. This is the same job, now. */
const deliver = (location: string, inMinutes = 0) =>
  db.query("select private.run_messages(now() + make_interval(mins => $2), $1)", [
    location,
    inMinutes,
  ]);

test("a guest books in Dutch, and staff read the Dutch message in an English office", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const place = await newRestaurant(db, { T1: [1, 2] });
  const address = newAddress();
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
  await page.goto(`reservations/?location=${place.slug}&guests=2&date=${dayAhead(4)}`);
  await page.getByRole("button", { name: "Nederlands" }).click();
  await expect(page.getByRole("heading", { name: "Kies een tijd" })).toBeVisible();
  await page.getByRole("radio", { name: "18:00" }).check();
  await page.getByRole("button", { name: "Verder met 18:00" }).click();

  // A mistake is explained in Dutch.
  await page.getByLabel("Naam", { exact: true }).fill("Ines Moreau");
  await page.getByLabel("E-mailadres").fill("ines");
  await page.getByLabel(/^Deze gegevens zijn verzonnen/).check();
  await page.getByRole("button", { name: "Reservering controleren" }).click();
  await expect(
    page.getByText("Vul een e-mailadres in, zoals naam@example.com.").first(),
  ).toBeVisible();
  await page.getByLabel("E-mailadres").fill("ines.moreau@example.invalid");
  await page.getByRole("button", { name: "Reservering controleren" }).click();

  // So is an answer of the server.
  await expect(page.getByRole("heading", { name: "Controleren en reserveren" })).toBeFocused();
  await db.query("update app.dining_tables set auto_book = false where location_id = $1", [
    place.id,
  ]);
  await page.getByRole("button", { name: "Deze tafel reserveren" }).click();
  await expect(
    page.getByText("Die tafel is net bezet. Kies een andere tijd.").first(),
  ).toBeVisible();
  await db.query("update app.dining_tables set auto_book = true where location_id = $1", [
    place.id,
  ]);
  await page.getByRole("button", { name: /Deze tafel reserveren|Opnieuw/ }).click();
  await expect(page.getByRole("heading", { name: "Uw tafel is gereserveerd" })).toBeVisible();
  await expectNoEnglish(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await checkPage(page);
  }

  await deliver(place.id);
  const manager = await newPerson("manager");
  await hire(db, manager, "manager", place.slug, false, false);
  const office = await (await browser.newContext()).newPage();
  const errors = watch(office);
  await enterStaffArea(office, manager);
  await setUpApp(office);
  await office.goto("admin/notifications/");
  await office.getByRole("button", { name: "Booking confirmation" }).click();
  await expect(office.getByText("In Dutch, a draft translation.")).toBeVisible();
  const subject = office.getByRole("heading", { name: /^Uw tafel bij .* is bevestigd$/ });
  await expect(subject).toHaveAttribute("lang", "nl");
  await expect(office.getByText(/^To i\*\*\*@example\.invalid/)).toBeVisible();
  expect(errors).toEqual([]);
});

test("a demo shows a mail service that fails, the attempts, and a retry by staff", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startDemo(page);
  await page.goto("admin/notifications/");
  await page.getByLabel("The simulated mail service does not answer").click();
  await expect(page.getByText("New messages now fail in this demo.")).toBeVisible();

  const { rows } = await db.query(
    `select l.id from app.locations l join app.organizations o on o.id = l.org_id
     where l.messages_fail and l.city = 'London' order by o.created_at desc limit 1`,
  );
  const demo = rows[0] as { id: string };
  await page.goto("admin/access/");
  await page.getByRole("link", { name: "Book a table as a guest" }).click();
  await expect(page.getByText("This books in your private demo.")).toBeVisible();
  let ahead = 3;
  while ([1, 2].includes(new Date(`${dayAhead(ahead)}T12:00:00Z`).getUTCDay())) ahead += 1;
  await page.getByLabel("Date").fill(dayAhead(ahead));
  await page.getByRole("button", { name: "See times" }).click();
  await page.getByRole("radio", { name: "18:00" }).check();
  await page.getByRole("button", { name: "Continue with 18:00" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Noa Visser");
  await page.getByLabel("Email").fill("noa.visser@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
  await page.getByRole("button", { name: "Review the booking" }).click();
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  for (const minutes of [0, 5, 20, 60]) await deliver(demo.id, minutes);

  await page.goto("admin/notifications/");
  await page.getByLabel("Show").selectOption("failed");
  await page.getByRole("button", { name: "Booking confirmation" }).first().click();
  await expect(page.getByText("Attempt failed")).toHaveCount(4);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/^That failed again\./)).toBeVisible();
  await page.getByLabel("The simulated mail service does not answer").click();
  await expect(page.getByText("Messages work again.")).toBeVisible();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await checkPage(page);
  }
  await deliver(demo.id, 90);
  await page.goto("admin/notifications/");
  await page.getByRole("button", { name: "Booking confirmation" }).first().click();
  await expect(page.getByRole("listitem").filter({ hasText: "Written and kept" })).toBeVisible();
  await expect(page.getByText("Tried again by staff")).toBeVisible();
  await page.goto("admin/activity/");
  await expect(page.getByText("Message to a guest tried again").first()).toBeVisible();
});

test("a guest orders and pays in Dutch", async ({ page }) => {
  test.setTimeout(90_000);
  await startDemo(page);
  await page.goto("admin/access/");
  await page.locator('a[href*="/order/"]').first().click();
  await page.getByRole("button", { name: "Nederlands" }).click();
  await expect(page.getByRole("heading", { name: "Bestellen en afhalen" })).toBeVisible();
  await page.getByRole("button", { name: /^In de gloed geroosterde biet toevoegen/ }).click();
  await expect(page.getByText("In de gloed geroosterde biet toegevoegd.")).toBeAttached();
  await expect(page.getByText("Totaal", { exact: true })).toBeVisible();
  await expectNoEnglish(page);
  await page.getByRole("link", { name: /^Verder met/ }).click();
  await page.getByLabel("Afhaaldag").selectOption({ index: 6 });
  await page.getByRole("radio").first().check();
  await page.getByLabel("Naam", { exact: true }).fill("Ines Moreau");
  await page.getByLabel("E-mailadres").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^Deze gegevens zijn verzonnen/).check();
  await expectNoEnglish(page);
  await page.getByRole("button", { name: /^Bestelling plaatsen/ }).click();
  await page.getByRole("button", { name: /betalen$/ }).click();
  await expect(page.getByText("Er valt online niets meer te betalen.")).toBeVisible();
  await expectNoEnglish(page);
  await checkPage(page);
});

test("a server cannot read the messages to guests", async ({ page }) => {
  const place = await newRestaurant(db, { T1: [1, 2] });
  const server = await newPerson("server");
  await hire(db, server, "server", place.slug);
  await enterStaffArea(page, server);
  await page.goto("admin/notifications/");
  await expect(page.getByText("Only owners and managers can see them.")).toBeVisible();
});
