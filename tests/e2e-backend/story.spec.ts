import type { Browser, Page } from "@playwright/test";
import type { Client } from "pg";
import { dayAhead, newRestaurant, openKitchen, retire } from "../integration/booking-support";
import { fromAddress, hire, newAddress, newPerson, openDatabase } from "../integration/support";
import { enterStaffArea, expect, open, setUpApp, test, watch } from "./support";

/** The whole house in one test: what one person does is what the next one sees. */
let db: Client;
test.beforeAll(async () => {
  db = await openDatabase();
});
test.afterAll(async () => {
  await retire(db);
  await db.end();
});

type Role = "manager" | "host" | "server" | "kitchen" | "cashier";
async function work(browser: Browser, role: Role, slug: string, section: string) {
  const page = await (await browser.newContext()).newPage();
  const errors = watch(page);
  const person = await newPerson(role);
  await hire(db, person, role, slug, false, false);
  await enterStaffArea(page, person);
  if (role === "manager") await setUpApp(page);
  await open(page, section);
  return { page, errors };
}
// In two days, because a guest can cancel online only until 24 hours before.
async function book(page: Page, slug: string, name: string) {
  const address = newAddress();
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
  await page.goto(`reservations/?location=${slug}&guests=2&date=${dayAhead(2)}`);
  await page.getByRole("radio", { name: "19:00" }).check();
  await page.getByRole("button", { name: "Continue with 19:00" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Email").fill("guest@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
  await page.getByRole("button", { name: "Review the booking" }).click();
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
}

test("bookings, a cancellation, a dinner, its stock, the money and the report agree", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const place = await newRestaurant(db, { T1: [1, 4], T2: [1, 4] }, { hours: [0, 1440] });
  const dishes = await openKitchen(db, place);
  await db.query(
    `with i as (insert into app.ingredients (org_id, location_id, name, unit, threshold)
       select org_id, id, 'Beef', 'g', 700 from app.locations where id = $1 returning *),
     m as (select private.move_stock(id, 'count', 1000, 'Opening stock') from i),
     r as (insert into app.recipes (org_id, location_id, menu_item_id, number) select org_id, location_id, $2, 1 from i returning *),
     l as (insert into app.recipe_lines (recipe_id, ingredient_id, org_id, location_id, quantity)
       select r.id, i.id, i.org_id, i.location_id, 200 from r, i)
     select 1`,
    [place.id, dishes.plain],
  );
  const { rows } = await db.query("select id from app.recipes where menu_item_id = $1", [
    dishes.plain,
  ]);
  await db.query("update app.menu_items set recipe_id = $2 where id = $1", [
    dishes.plain,
    rows[0].id,
  ]);
  await db.query(
    "select private.move_stock(id, 'count', 1000, 'Opening stock') from app.ingredients where location_id = $1 and balance = 0",
    [place.id],
  );

  // Two guests book. One of them cancels, and the host sees both.
  const other = await (await browser.newContext()).newPage();
  await book(page, place.slug, "Ines Moreau");
  await book(other, place.slug, "Noa Visser");
  await other.getByRole("button", { name: "Cancel the booking" }).click();
  await other.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(other.getByRole("heading", { name: "Your booking is cancelled" })).toBeVisible();
  const host = await work(browser, "host", place.slug, "Reservations");
  await host.page.getByLabel("Date", { exact: true }).fill(dayAhead(2));
  await expect(
    host.page
      .getByRole("region", { name: "Bookings", exact: true })
      .getByRole("button", { name: "Ines Moreau" }),
  ).toBeVisible();
  await expect(
    host.page
      .getByRole("region", { name: "Cancelled, expired and no-shows" })
      .getByRole("button", { name: "Noa Visser" }),
  ).toBeVisible();

  // A server orders two dishes, the kitchen cooks them, a cashier takes the payment.
  const server = await work(browser, "server", place.slug, "Till");
  await server.page.getByRole("button", { name: /^T1 / }).click();
  await server.page.getByRole("button", { name: /^Plain dish/ }).click();
  await server.page.getByRole("button", { name: /^Plain dish/ }).click();
  await server.page.getByRole("button", { name: "Send 2 dishes to the kitchen" }).click();
  await expect(server.page.getByText("2 dishes sent to the kitchen.")).toBeVisible();
  const kitchen = await work(browser, "kitchen", place.slug, "Kitchen");
  await kitchen.page.getByRole("button", { name: /^Start cooking/ }).click();
  await kitchen.page.getByRole("button", { name: /^Ready, Table T1/ }).click();
  await server.page.reload();
  await server.page.getByRole("button", { name: /^T1 / }).click();
  await server.page.getByRole("button", { name: /^Served/ }).click();
  const cashier = await work(browser, "cashier", place.slug, "Till");
  await cashier.page.getByRole("button", { name: /^T1 / }).click();
  await cashier.page.getByRole("button", { name: "Record €20.00 by card" }).click();
  await cashier.page.getByRole("button", { name: "Close the bill" }).click();
  await expect(cashier.page.getByRole("heading", { name: "Receipt, Table T1" })).toBeVisible();

  // The manager finds all of it: the stock, the messages, the numbers.
  const manager = await work(browser, "manager", place.slug, "Stock");
  await expect(manager.page.getByRole("row", { name: /Beef/ })).toContainText("600 g, low");
  await db.query("select private.run_messages(now(), $1)", [place.id]);
  await open(manager.page, "Messages to guests");
  await expect(
    manager.page.getByRole("button", { name: "Booking confirmation" }).first(),
  ).toBeVisible();
  await open(manager.page, "Reports");
  await manager.page.getByLabel("Period", { exact: true }).selectOption("own");
  await manager.page.getByLabel("Last day").fill(dayAhead(2));
  const report = manager.page.getByTestId("report");
  await expect(report.getByText("2 guests in 1 bookings")).toBeVisible();
  await expect(report.getByText("€20.00 in 30 days, after refunds")).toBeVisible();
  await expect(report.getByText("50%", { exact: true })).toBeVisible();
  await expect(report.getByRole("row", { name: /^Plain dish 2 €20\.00/ })).toBeVisible();
  await expect(report.getByRole("row", { name: /^Beef 0 g 400 g 600 g Low/ })).toBeVisible();
  for (const { errors } of [host, server, kitchen, cashier, manager]) expect(errors).toEqual([]);
});
