import type { Page } from "@playwright/test";
import type { Client } from "pg";
import {
  book,
  dayAhead,
  line,
  newRestaurant,
  openKitchen,
  order,
  pickupTimes,
  retire,
  tableCode,
  times,
} from "../integration/booking-support";
import {
  fromAddress,
  hire,
  newAddress,
  newPerson,
  openDatabase,
  rpc,
} from "../integration/support";
import {
  checkPage,
  enterStaffArea,
  expect,
  open,
  setUpApp,
  signIn,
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

const HOURS = { hours: [0, 1440] as [number, number] };
const GUEST = "Ines Moreau";
const day = dayAhead(3);

/** Each guest comes from its own address, because one address may order only a few times an hour. */
async function asGuest(page: Page) {
  const address = newAddress();
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
}
const docket = (page: Page) => page.getByRole("region", { name: "Your order" });

async function fillGuest(page: Page) {
  await page.getByLabel("Name", { exact: true }).fill(GUEST);
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
}
async function toCheckout(page: Page, time = "12:00") {
  await docket(page)
    .getByRole("link", { name: /^Continue with/ })
    .click();
  await expect(page.getByRole("heading", { name: "Check and order" })).toBeFocused();
  await page.getByLabel("Pickup day").selectOption(day);
  await page.getByRole("radio", { name: time }).check();
}
async function work(page: Page, role: "manager" | "server" | "kitchen", slug: string) {
  const person = await newPerson(role);
  await hire(db, person, role, slug, false, false);
  await enterStaffArea(page, person);
  if (role === "manager") await setUpApp(page);
}

test("a guest orders for pickup and follows it while staff work on it", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, {}, HOURS);
  await openKitchen(db, place);
  await asGuest(page);
  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await expect(docket(page).getByText("€20.00").first()).toBeVisible();

  // A dish with a required choice says what is missing.
  const choose = page.getByRole("button", { name: "Choose for Steak" });
  await choose.click();
  await page.getByRole("button", { name: "Add to your order" }).click();
  await expect(page.getByText("Choose one.")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Greens" })).toBeFocused();
  await page.getByRole("radio", { name: "Fries, €2.50 more" }).check();
  await page.getByLabel("Note for the kitchen, optional").fill("Medium");
  await page.getByRole("button", { name: "Add to your order" }).click();
  await expect(choose).toBeFocused();
  await expect(docket(page).getByText("€42.50")).toBeVisible();
  await expect(
    docket(page).getByText("Includes €7.08 tax, at an example rate of 20%."),
  ).toBeVisible();

  await docket(page).getByRole("button", { name: "One less Plain dish" }).click();
  await expect(docket(page).getByText("€32.50")).toBeVisible();
  await page.reload();
  await expect(docket(page).getByText("€32.50")).toBeVisible();

  await docket(page).getByRole("link", { name: "Continue with 2 dishes" }).click();
  await page.getByRole("button", { name: "Place the order, €32.50" }).click();
  await expect(page.getByText("Choose a pickup time.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await page.getByLabel("Pickup day").selectOption(day);
  await page.getByRole("radio", { name: "12:00" }).check();
  await fillGuest(page);
  await page.getByRole("button", { name: "Place the order, €32.50" }).click();
  await expect(
    page.getByRole("heading", { name: "Your order is with the restaurant" }),
  ).toBeVisible();
  const link = await page.getByLabel("Private link").inputValue();
  expect(page.url()).not.toContain("order=");

  // Staff accept, the kitchen cooks, staff hand it over.
  const server = await (await browser.newContext()).newPage();
  const kitchen = await newPerson("kitchen");
  await hire(db, kitchen, "kitchen", place.slug, false, false);
  const errors = watch(server);
  await work(server, "server", place.slug);
  await open(server, "Orders");
  const waiting = server.getByRole("region", { name: "Waiting for an answer" });
  await waiting.getByRole("button", { name: /^Accept / }).click();
  const cooking = server.getByRole("region", { name: "In the kitchen" });
  await expect(cooking.getByText(GUEST)).toBeVisible();
  await expect(cooking.getByRole("button", { name: /^Start cooking/ })).toHaveCount(0);
  await cooking.getByRole("button").first().click();
  const drawer = server.getByRole("dialog");
  await expect(drawer.getByText("i***@example.invalid")).toBeVisible();
  await expect(drawer.getByText("Medium")).toBeVisible();
  await server.keyboard.press("Escape");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Your order is accepted" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel the order" })).toHaveCount(0);

  const { rows } = await db.query("select id from app.orders where location_id = $1", [place.id]);
  for (const [version, status] of [
    [2, "preparing"],
    [3, "ready"],
  ]) {
    await rpc("set_order_status", kitchen.token, {
      p_order_id: rows[0].id,
      p_version: version,
      p_status: status,
      p_reason: null,
    });
  }
  // The page asks for news by itself.
  await page.clock.install();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your order is ready" })).toBeVisible();
  await server.reload();
  await server.getByRole("button", { name: /^Collected / }).click();
  await expect(
    server.getByRole("region", { name: "With the guest" }).getByText(GUEST),
  ).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("heading", { name: "Enjoy your meal" })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "Enjoy your meal" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a price change and a sold-out dish are shown before anything is ordered", async ({
  page,
}) => {
  const place = await newRestaurant(db, {}, HOURS);
  const dishes = await openKitchen(db, place);
  await asGuest(page);
  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await page.getByRole("button", { name: "Add Odd dish" }).click();
  await toCheckout(page);
  await fillGuest(page);
  await db.query(
    `select private.publish_document(jsonb_populate_record(d, jsonb_build_object('draft',
       jsonb_set(d.draft, '{sections,0,items,0,price}', '1500'))))
     from app.documents d where location_id = $1 and kind = 'menu'`,
    [place.id],
  );
  await page.getByRole("button", { name: "Place the order, €13.33" }).click();
  await expect(page.getByText(/The total is now €18.33/)).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(GUEST);

  await db.query("update app.menu_items set sold_out = true where id = $1", [dishes.odd]);
  await page.getByRole("button", { name: "Place the order, €18.33" }).click();
  await expect(page.getByText("Sold out just now. Remove it to continue.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Change the dishes to continue" })).toBeDisabled();
  await page.getByRole("link", { name: "Change the dishes" }).click();
  await docket(page).getByRole("button", { name: "Remove Odd dish" }).click();
  await expect(docket(page).getByText("€15.00").first()).toBeVisible();
  const { rows } = await db.query("select count(*)::int n from app.orders where location_id = $1", [
    place.id,
  ]);
  expect(rows[0].n).toBe(0);
});

test("each restaurant keeps its own list", async ({ page }) => {
  await page.goto("order/?location=london");
  const choice = page.getByRole("navigation", { name: "Restaurant", exact: true });
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await expect(docket(page).getByText("£8.00").first()).toBeVisible();
  await choice.getByRole("link", { name: "Paris" }).click();
  await expect(docket(page).getByText("Nothing here yet. Add a dish from the menu.")).toBeVisible();
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await expect(docket(page).getByText("€9.00").first()).toBeVisible();
  await choice.getByRole("link", { name: "London 1 dish waiting" }).click();
  await expect(docket(page).getByText("£8.00").first()).toBeVisible();
});

test("a lost reply never orders twice", async ({ page }) => {
  const place = await newRestaurant(db, {}, HOURS);
  await openKitchen(db, place);
  await asGuest(page);
  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await toCheckout(page);
  await fillGuest(page);
  // The first order arrives, and its reply does not.
  await page.route(
    "**/rpc/place_order",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Place the order, €10.00" }).click();
  await expect(page.getByText(/we do not know if your order arrived/)).toBeVisible();
  await page.getByRole("button", { name: "Send again, €10.00" }).click();
  await expect(
    page.getByRole("heading", { name: "Your order is with the restaurant" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel the order" }).click();
  await page.getByRole("button", { name: "Yes, cancel my order" }).click();
  await expect(page.getByRole("heading", { name: "This order is cancelled" })).toBeVisible();
  const { rows } = await db.query("select status from app.orders where location_id = $1", [
    place.id,
  ]);
  expect(rows).toEqual([{ status: "cancelled" }]);
});

test("a table orders with its card, until a manager replaces the code", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] }, HOURS);
  await openKitchen(db, place);
  const manager = await (await browser.newContext()).newPage();
  const errors = watch(manager);
  await work(manager, "manager", place.slug);
  await open(manager, "Ordering");
  const href = await manager
    .getByRole("link", { name: "Open the menu for table T1 in a new tab" })
    .getAttribute("href");

  await asGuest(page);
  await page.goto(href ?? "");
  await expect(page.getByRole("heading", { name: "Order at table T1" })).toBeVisible();
  expect(page.url()).not.toContain("#");
  await expect(page.getByRole("navigation", { name: "Restaurant", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await docket(page).getByRole("link", { name: "Continue with 1 dish" }).click();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill(GUEST);
  await page.getByLabel(/^These details are invented/).check();
  await page.getByRole("button", { name: "Place the order, €10.00" }).click();
  await expect(
    page.getByRole("heading", { name: "Your order is with the restaurant" }),
  ).toBeVisible();
  await expect(page.getByText("T1", { exact: true })).toBeVisible();

  await manager.getByRole("button", { name: "Make a new code for table T1" }).click();
  await manager.getByRole("button", { name: "Yes, end the old code for table T1" }).click();
  await expect(manager.getByText("Table T1 has a new code. Print its card again.")).toBeVisible();
  await page.goto(href ?? "");
  await page.reload();
  await expect(page.getByText(/This table code does not work/)).toBeVisible();

  // The rules reach the public page.
  await manager.getByLabel("Take pickup orders on the website").uncheck();
  await manager.getByLabel("Minutes to prepare").fill("5");
  await manager.getByRole("button", { name: "Save the rules" }).click();
  await expect(manager.getByText("Enter 10 to 240 minutes.")).toBeVisible();
  await manager.getByLabel("Minutes to prepare").fill("45");
  await manager.getByRole("button", { name: "Save the rules" }).click();
  await expect(manager.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto("order/?location=london");
  await expect(page.getByRole("heading", { name: "Order for pickup" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Hearth bread" })).toBeVisible();
  await expect(page.locator(`a[href*="location=${place.slug}"]`)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("an account holds the guest's visits, details and an earlier booking", async ({ page }) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] }, HOURS);
  await openKitchen(db, place);
  const start = (await times(place.id, day, 2)).times.find((time) => time.label === "19:00")!;
  const earlier = await book(place.id, start.startsAt, 2);
  const person = await newPerson("ines");
  await signIn(page, person.email, person.password);
  await expect(page.getByText("Nothing planned.")).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill(GUEST);
  await page.getByLabel("Usual restaurant").selectOption(place.id);
  await page.getByLabel("Usual party").selectOption("2");
  await page.getByLabel("Note for bookings").fill("A quiet table");
  await page.getByRole("button", { name: "Save your details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  // The private link, not the email address, brings the earlier booking in.
  await page.goto(`manage-booking/#booking=${earlier.body.token}`);
  await page.getByRole("button", { name: "Add this to my account" }).click();
  await expect(page.getByText("Added to your account.")).toBeVisible();

  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await toCheckout(page, "13:00");
  await page.getByRole("button", { name: "Use the details from my account" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(GUEST);
  await expect(page.getByLabel("Email")).toHaveValue(person.email);
  await page.getByLabel(/^These details are invented/).check();
  await page.getByRole("button", { name: "Place the order, €10.00" }).click();
  await expect(page.getByText("This is also in your account.")).toBeVisible();

  await page.goto("account/");
  const coming = page.getByRole("region", { name: "Coming up" });
  await expect(coming.getByRole("listitem")).toHaveCount(2);
  await coming.getByRole("button", { name: `Open ${earlier.body.reference}` }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  await expect(page.getByText(/only you can open it here/)).toBeVisible();
  await page.getByRole("button", { name: "Cancel the booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is cancelled" })).toBeVisible();

  // An open order keeps the account, and a finished one lets it go.
  await page.goto("account/");
  await expect(page.getByRole("region", { name: "Earlier" }).getByText("Cancelled")).toBeVisible();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Yes, delete my account" }).click();
  await expect(page.getByText(/You still have a booking or an order/)).toBeVisible();
  await coming.getByRole("button", { name: /^Open/ }).click();
  await page.getByRole("button", { name: "Cancel the order" }).click();
  await page.getByRole("button", { name: "Yes, cancel my order" }).click();
  await expect(page.getByRole("heading", { name: "This order is cancelled" })).toBeVisible();
  await page.goto("account/");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Yes, delete my account" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // Without the account, its records open for nobody by ID.
  await page.goto("order/status/");
  await expect(page.getByText(/This link does not open an order/)).toBeVisible();
});

test("a demo visitor orders in their own copy and works on it", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await startDemo(page);
  await page.getByRole("link", { name: "Order for pickup as a guest" }).click();
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  const address = page.url();
  await toCheckoutAnyTime(page);
  await fillGuest(page);
  await page.getByRole("button", { name: "Place the order, £8.00" }).click();
  await expect(
    page.getByRole("heading", { name: "Your order is with the restaurant" }),
  ).toBeVisible();
  await page.goto("admin/orders/");
  const row = page.getByRole("listitem").filter({ hasText: GUEST });
  await row.getByRole("button", { name: /^Accept/ }).click();
  await row.getByRole("button", { name: /^Start cooking/ }).click();
  await row.getByRole("button", { name: /^Mark as ready/ }).click();
  await expect(page.getByRole("region", { name: "Ready" }).getByText(GUEST)).toBeVisible();
  const waiting = page.getByRole("region", { name: "Waiting for an answer" });
  await waiting.getByRole("button").first().click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Refuse", exact: true }).click();
  await drawer.getByRole("button", { name: "Yes, refuse the order" }).click();
  await expect(drawer.getByText(/Give a reason/)).toBeVisible();
  await drawer.getByLabel("Reason").fill("The oven is down");
  await drawer.getByRole("button", { name: "Yes, refuse the order" }).click();
  await expect(drawer.getByText("Refused: The oven is down")).toBeVisible();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(address);
  await expect(stranger.getByText("This demo is not open in this browser any more.")).toBeVisible();
});

/** Demo restaurants keep real hours. London opens on Tuesday to Sunday, so two days are enough. */
async function toCheckoutAnyTime(page: Page) {
  await docket(page)
    .getByRole("link", { name: /^Continue with/ })
    .click();
  await page.getByLabel("Pickup day").selectOption({ index: 6 });
  await page.getByRole("radio").first().check();
}

test("an outage never shows a total or claims an order", async ({ page }) => {
  await page.goto("order/?location=london");
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await expect(docket(page).getByText("£8.00").first()).toBeVisible();
  await page.route("**/rest/v1/rpc/*", (route) => route.abort());
  await docket(page).getByRole("button", { name: "One more Hearth bread" }).click();
  await expect(docket(page).getByRole("button", { name: "Waiting for the total" })).toBeDisabled();
  await expect(docket(page).getByText("£8.00")).toHaveCount(0);
  await page.unroute("**/rest/v1/rpc/*");
  await docket(page).getByRole("button", { name: "Try again" }).click();
  await expect(docket(page).getByText("£16.00").first()).toBeVisible();
});

test("order, account and staff order pages fit and pass axe from 320 to 1920px", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const place = await newRestaurant(db, { T1: [1, 2], F1: [2, 4] }, HOURS);
  const dishes = await openKitchen(db, place);
  const at = (await pickupTimes(place.id, day)).times[40]!.startsAt;
  const made = await order(place.id, [line(dishes.steak, 2, [dishes.extra], "Medium")], {
    p_pickup_at: at,
    p_note: "Side door, please",
  });
  await order(place.id, [line(dishes.plain)], {
    p_table: await tableCode(db, place.tables.T1!),
    p_email: null,
  });
  const each = async () => {
    for (const width of [320, 390, 768, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
  };
  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await page.getByRole("button", { name: "Choose for Steak" }).click();
  await expect(docket(page).getByText("€10.00").first()).toBeVisible();
  await each();
  await toCheckout(page);
  await each();
  await page.goto(`order/status/#order=${made.body.token}`);
  await expect(
    page.getByRole("heading", { name: "Your order is with the restaurant" }),
  ).toBeVisible();
  await each();
  const person = await newPerson("viewer");
  await signIn(page, person.email, person.password);
  await expect(page.getByLabel("Usual restaurant")).toBeVisible();
  await each();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await work(page, "manager", place.slug);
  await open(page, "Orders");
  await expect(page.getByRole("button", { name: /^Accept/ }).first()).toBeVisible();
  await each();
  await page.getByRole("button", { name: made.body.reference, exact: true }).click();
  await expect(page.getByRole("dialog").getByText("Side door, please")).toBeVisible();
  await each();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "Ordering");
  await expect(page.getByRole("img", { name: "Code for table T1" })).toBeVisible();
  await each();
});
