import { readFile } from "node:fs/promises";
import type { Client } from "pg";
import { newRestaurant, retire } from "../integration/booking-support";
import { hire, newPerson, openDatabase } from "../integration/support";
import { checkPage, enterStaffArea, expect, setUpApp, startDemo, test } from "./support";

let db: Client;
test.beforeAll(async () => {
  db = await openDatabase();
});
test.afterAll(async () => {
  await retire(db);
  await db.end();
});

const WIDTHS = [320, 390, 768, 1440, 1920];

test("an owner reads reports, compares restaurants and downloads a file", async ({ page }) => {
  test.setTimeout(120_000);
  await startDemo(page);
  await page.goto("admin/analytics/");
  await expect(page.getByRole("heading", { name: "Money taken by day" })).toBeVisible();

  // The page shows what the database holds.
  const { rows } = await db.query(
    `with place as (select l.* from app.locations l join app.organizations o on o.id = l.org_id and o.kind = 'demo'
       where l.city = 'London' order by o.created_at desc limit 1)
     select l.id, (select sum(party_size)::int from app.reservations where location_id = l.id
         and status in ('confirmed', 'seated', 'completed')
         and (starts_at at time zone l.time_zone)::date between current_date - 27 and current_date) as guests,
       (select to_char(sum(amount_minor) / 100.0, 'FM999,999,990.00') from (select location_id, amount_minor, created_at from app.tenders
           union all select location_id, amount_minor, created_at from app.payment_events) m where location_id = l.id
         and (created_at at time zone l.time_zone)::date between current_date - 27 and current_date) as money
     from place l`,
  );
  const report = page.getByTestId("report");
  await expect(report.getByText(`${rows[0].guests} guests in `)).toBeVisible();
  await expect(report.getByText(new RegExp(`^£${rows[0].money} in 28 days`))).toBeVisible();

  // Each column can be read with the keyboard.
  const chart = page.getByRole("slider", { name: /^Guests by day/ });
  await chart.focus();
  await expect(chart).toHaveAttribute("aria-valuenow", "28");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await expect(chart).toHaveAttribute("aria-valuenow", "2");
  await expect(chart).toHaveAttribute("aria-valuetext", /^\w{3}, \d+ \w+ \d{4}: \d+ guests?$/);
  await chart.blur();

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await checkPage(page);
  }

  // Dates that cannot be used are explained, and the last good report stays.
  await page.getByLabel("Period", { exact: true }).selectOption("own");
  await page.getByLabel("First day").fill("2030-01-01");
  await expect(page.getByText("Choose a last day that is not before the first.")).toBeVisible();
  await expect(report.getByRole("heading", { name: "Guests by day" })).toBeVisible();

  await page.getByLabel("Period", { exact: true }).selectOption("90");
  await page.getByLabel("Restaurants", { exact: true }).selectOption("EUR");
  await expect(page.getByRole("heading", { name: "Money taken by week" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Restaurants side by side" })).toBeVisible();
  await expect(report).not.toContainText("£");
  await expect(report).toContainText("€");
  await page.getByText("Every day as a table").click();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await checkPage(page);
  }

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download figures by day" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^maison-ember-days-.*\.csv$/);
  const text = await readFile((await file.path())!, "utf8");
  expect(text.startsWith("\uFEFFDate,Restaurant,")).toBe(true);
  expect(text).toContain('"Paris","Europe/Paris"');
  await expect(page.getByText("Figures by day: the file is ready.")).toBeVisible();
  await page.goto("admin/activity/");
  await page.getByLabel("Restaurant", { exact: true }).selectOption("paris");
  await expect(page.getByText(/^Report file downloaded/).first()).toBeVisible();
});

test("a new restaurant has an honest empty report, and a server has none", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2] });
  const [manager, server] = await Promise.all([newPerson("manager"), newPerson("server")]);
  await hire(db, manager, "manager", place.slug, false, false);
  await hire(db, server, "server", place.slug);
  await enterStaffArea(page, manager);
  await setUpApp(page);
  await page.goto("admin/analytics/");
  await expect(page.getByRole("heading", { name: "Nothing to show yet" })).toBeVisible();
  await expect(page.getByText("N/A").first()).toBeVisible();
  await expect(page.getByLabel("Restaurants", { exact: true }).locator("option")).toHaveCount(1);

  const other = await (await browser.newContext()).newPage();
  await enterStaffArea(other, server);
  await other.goto("admin/analytics/");
  await expect(other.getByText("Only owners and managers can see them.")).toBeVisible();
  await expect(other.getByRole("link", { name: "Reports" })).toHaveCount(0);
});
