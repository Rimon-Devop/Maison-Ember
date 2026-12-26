import type { Browser, Page } from "@playwright/test";
import type { Client } from "pg";
import {
  line,
  newRestaurant,
  openKitchen,
  order,
  retire,
  tableCode,
  type TestRestaurant,
} from "../integration/booking-support";
import { hire, newPerson, openDatabase } from "../integration/support";
import {
  checkPage,
  enterStaffArea,
  expect,
  open,
  setUpApp,
  startDemo,
  test,
  watch,
} from "./support";

let db: Client;
test.beforeAll(async () => {
  db = await openDatabase();
});
test.afterAll(async () => {
  await retire(db);
  await db.end();
});

async function shop() {
  const place = await newRestaurant(db, { T1: [1, 4] }, { hours: [0, 1440] });
  return { place, dishes: await openKitchen(db, place) };
}
async function work(
  browser: Browser,
  role: "manager" | "server" | "inventory",
  place: TestRestaurant,
  section: string,
) {
  const page = await (await browser.newContext()).newPage();
  const errors = watch(page);
  const person = await newPerson(role);
  await hire(db, person, role, place.slug, false, false);
  await enterStaffArea(page, person);
  if (role === "manager") await setUpApp(page);
  await open(page, section);
  return { page, errors };
}
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });

test("from a delivery to a recipe to an order, the stock follows", async ({ browser }) => {
  test.setTimeout(120_000);
  const { place, dishes } = await shop();
  const { page, errors } = await work(browser, "inventory", place, "Stock");
  await page.getByRole("button", { name: "New ingredient" }).click();
  await dialog(page, "New ingredient").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Enter a name of up to 80 characters.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Beef");
  await page.getByLabel("Warn at").fill("500");
  await dialog(page, "New ingredient").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Beef saved.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Beef/ })).toContainText("0 g, low");

  await open(page, "Suppliers");
  await expect(page.getByRole("button", { name: "New purchase" })).toBeDisabled();
  await page.getByRole("button", { name: "New supplier" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Test farm");
  await page.getByRole("button", { name: "Save the supplier" }).click();
  await expect(page.getByText("Test farm saved.")).toBeVisible();
  await page.getByRole("button", { name: "New purchase" }).click();
  await page.getByRole("button", { name: "Mark as ordered" }).click();
  await expect(page.getByText("Choose an ingredient.")).toBeVisible();
  await page.getByLabel("Ingredient 1", { exact: true }).selectOption({ label: "Beef" });
  await page.getByLabel("Amount of Beef").fill("1.5");
  await page.getByLabel("Unit of Beef").selectOption("kg");
  await page.getByLabel("Price for it all, €, Beef").fill("42.50");
  await page.getByRole("button", { name: "Mark as ordered" }).click();
  await expect(page.getByText(/nothing was sent/)).toBeVisible();
  await page.getByRole("button", { name: /^Test farm,/ }).click();
  const field = page.getByLabel("Beef, g");
  await expect(field).toHaveValue("1500");
  await field.fill("1600");
  await page.getByRole("button", { name: "Add to the stock" }).click();
  await expect(page.getByText("Only 1.5 kg is still expected.")).toBeVisible();
  await field.fill("550");
  // The first answer gets lost. Sending it again adds nothing twice.
  await page.route(
    "**/rpc/receive_purchase",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Add to the stock" }).click();
  await expect(page.getByText(/did not answer as expected/)).toBeVisible();
  await page.getByRole("button", { name: "Add to the stock" }).click();
  await expect(page.getByText(/added to the stock\.$/)).toBeVisible();
  await expect(page.getByText(/^Partly received/)).toBeVisible();

  await open(page, "Stock");
  await expect(page.getByRole("row", { name: /Beef/ })).toContainText("550 g");
  await page.getByRole("button", { name: "Recipes" }).click();
  await expect(page.getByText("No recipe yet, so it sells without taking stock")).toHaveCount(3);
  await page.getByRole("button", { name: "Plain dish" }).click();
  await page.getByLabel("Ingredient 1", { exact: true }).selectOption({ label: "Beef" });
  await page.getByLabel("Amount of Beef").fill("0,2");
  await page.getByLabel("Unit of Beef").selectOption("kg");
  await page.getByRole("button", { name: "Save the recipe" }).click();
  await expect(page.getByText(/^Recipe of Plain dish saved/)).toBeVisible();
  const dish = page.getByRole("listitem").filter({ hasText: "Plain dish" });
  await expect(dish).toContainText("200 g Beef");
  await expect(dish).toContainText("2 portions");

  // Two orders of two portions. The second cannot be accepted, and says why.
  const code = await tableCode(db, place.tables.T1!);
  const placed: Awaited<ReturnType<typeof order>>[] = [];
  for (let n = 0; n < 2; n += 1) {
    placed.push(await order(place.id, [line(dishes.plain, 2)], { p_table: code, p_email: null }));
  }
  const server = await work(browser, "server", place, "Orders");
  const accept = (n: number) =>
    server.page
      .getByRole("listitem")
      .filter({ hasText: placed[n]!.body.reference })
      .getByRole("button", { name: /^Accept/ });
  await accept(0).click();
  await expect(accept(0)).toHaveCount(0);
  await accept(1).click();
  await expect(server.page.getByText("Not enough Beef: 400 g needed, 150 g left.")).toBeVisible();
  await expect(accept(1)).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Every change" }).click();
  await expect(page.getByText(`Beef: Order accepted ${placed[0]!.body.reference}`)).toBeVisible();
  await page.getByRole("button", { name: "Recipes" }).click();
  await expect(dish).toContainText("Sold out");
  // Guests see it as well.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`order/?location=${place.slug}`);
  await expect(guest.getByRole("heading", { name: "Plain dish" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Add Plain dish" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("waste and counts need a reason, and a manager sees them in the changes", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { place } = await shop();
  const { page } = await work(browser, "manager", place, "Stock");
  await page.getByRole("button", { name: "New ingredient" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Eggs");
  await page.getByLabel("Kept in").selectOption({ label: "Pieces" });
  await dialog(page, "New ingredient").getByRole("button", { name: "Save" }).click();
  const eggs = page.getByRole("button", { name: "Eggs" });
  await eggs.click();
  await page.getByRole("radio", { name: "I counted what is there" }).check();
  await page.getByLabel("Amount that is there now").fill("30");
  await page.getByRole("button", { name: "Save the count" }).click();
  await expect(page.getByText("Give a reason of up to 200 characters.")).toBeVisible();
  await page.getByLabel("Reason").fill("Monday count");
  await page.getByRole("button", { name: "Save the count" }).click();
  await expect(page.getByText("Eggs counted.")).toBeVisible();
  await eggs.click();
  await page.getByLabel("Amount wasted").fill("31");
  await page.getByLabel("Reason").fill("Dropped");
  await page.getByRole("button", { name: "Record the waste" }).click();
  await expect(page.getByText("Only 30 is left.")).toBeVisible();
  await page.getByLabel("Amount wasted").fill("4");
  await page.getByRole("button", { name: "Record the waste" }).click();
  await expect(page.getByRole("row", { name: /Eggs/ })).toContainText("26");
  await open(page, "Changes");
  await expect(page.getByText("Waste of Eggs recorded")).toBeVisible();
});

test("a server has no stock pages, and an outage shows no amounts", async ({ browser }) => {
  const { place } = await shop();
  const { page } = await work(browser, "server", place, "Orders");
  await expect(page.getByRole("link", { name: "Stock", exact: true })).toHaveCount(0);
  await page.goto("admin/inventory/");
  await expect(page.getByText("Only owners, managers and stock staff can see it.")).toBeVisible();
  const keeper = await work(browser, "inventory", place, "Suppliers");
  await expect(keeper.page.getByText("No purchase is open.")).toBeVisible();
  await keeper.page.route("**/rpc/get_stock", (route) => route.abort());
  await open(keeper.page, "Stock");
  await expect(keeper.page.getByText(/did not answer as expected/)).toBeVisible();
  await expect(keeper.page.getByRole("table")).toHaveCount(0);
});

test("stock and supplier pages of a demo fit and pass axe from 320 to 1920px", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watch(page);
  await startDemo(page);
  const each = async () => {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await open(page, "Stock");
  await expect(page.getByRole("row", { name: /Walnuts/ })).toContainText("low");
  await each();
  await page.getByRole("button", { name: "Beef ribeye" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByText(/^Order accepted/)
      .first(),
  ).toBeVisible();
  await each();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Beef ribeye" })).toBeFocused();
  await page.getByRole("button", { name: "Recipes" }).click();
  await each();
  await page.getByRole("button", { name: "Dry-aged beef ribeye" }).click();
  await each();
  await page.keyboard.press("Escape");
  await open(page, "Suppliers");
  await expect(page.getByText(/expected/).first()).toBeVisible();
  await each();
  await page.getByRole("region", { name: "Open purchases" }).getByRole("button").first().click();
  await each();
  expect(errors).toEqual([]);
});
