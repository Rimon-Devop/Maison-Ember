// Screenshots of the connected account and staff pages. Needs the local backend, freshly reset, and
// the build made by scripts/test-backend-ui.mjs. Usage: node scripts/capture-backend-evidence.mjs <folder> <accounts|content|bookings|orders|till|stock|money|messages|reports>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [folder, group] = process.argv.slice(2);
if (
  !folder ||
  ![
    "accounts",
    "content",
    "bookings",
    "orders",
    "till",
    "stock",
    "money",
    "messages",
    "reports",
  ].includes(group)
)
  throw new Error("Pass a folder and a group");
mkdirSync(folder, { recursive: true });

// The Auth settings expect this port.
const origin = `http://127.0.0.1:4173${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
const server = spawn(process.execPath, ["scripts/serve-export.mjs", "--port", "4173"]);
const sizes = { 320: 700, 390: 844, 768: 1024, 1440: 900, 1920: 1080 };
let browser;
try {
  await new Promise((ready, fail) => {
    server.stdout.once("data", ready);
    server.stderr.pipe(process.stderr);
    server.once("exit", (code) => fail(new Error(`Local server stopped with code ${code}`)));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8_000);
  const capture = async (name) => {
    for (const [width, height] of Object.entries(sizes)) {
      await page.setViewportSize({ width: Number(width), height });
      await page.evaluate(() => (scrollTo(0, 0), document.fonts.ready));
      await page.screenshot({ path: join(folder, `${name}-${width}.png`), fullPage: true });
    }
  };
  if (group === "accounts") await accounts(page, capture);
  if (group === "content") await content(page, capture);
  if (group === "bookings") await bookings(page, capture);
  if (group === "orders") await orders(page, capture);
  if (group === "till") await till(page, capture);
  if (group === "stock") await stock(page, capture);
  if (group === "money") await money(page, capture);
  if (group === "messages") await messages(page, capture);
  if (group === "reports") await reports(page, capture);
} finally {
  await browser?.close();
  server.kill();
}

async function startDemo(page) {
  await page.goto(`${origin}/admin/access/`);
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await page.getByText("Open today").waitFor();
}

async function accounts(page, capture) {
  for (const [name, route, heading] of [
    ["account", "/account/", "Sign in"],
    ["register", "/account/register/", "Your sign-in details"],
    ["reset", "/account/reset/", "Where should we send the link?"],
    ["invitation", "/auth/invite/", "This link is not complete"],
    ["staff-start", "/admin/access/", "Try it as a visitor"],
  ]) {
    await page.goto(origin + route);
    await page.getByRole("heading", { name: heading, exact: true }).waitFor();
    await capture(name);
  }
  await page.getByRole("button", { name: "Start a private demo" }).click();
  await page.getByText("Open today").waitFor();
  await capture("staff-overview");
  await page.goto(`${origin}/admin/settings/`);
  await page.getByLabel("Introduction").waitFor();
  await capture("staff-settings");
  await page.goto(`${origin}/admin/locations/`);
  await page.getByText("3 published").waitFor();
  await capture("staff-restaurants");
  await page.goto(`${origin}/admin/staff/`);
  await page.getByLabel("Name").fill("Noa Lind");
  await page.getByLabel("Email").fill("noa.lind@example.invalid");
  await page.getByRole("button", { name: "Create invitation link" }).click();
  await page.getByText("The link for Noa Lind is ready.").waitFor();
  await page.getByRole("button", { name: "Invite another" }).click();
  await page.getByLabel("Role of Tomas Rell", { exact: true }).selectOption("server");
  await page.getByRole("button", { name: "Save role of Tomas Rell" }).click();
  await page.getByText("Tomas Rell is now server.").waitFor();
  await capture("staff-people");
  await page.goto(`${origin}/admin/activity/`);
  await page.getByText("Tomas Rell changed from host to server").waitFor();
  await capture("staff-changes");
  await page.goto(`${origin}/admin/access/`);
  await page.getByLabel("See London as").selectOption("kitchen");
  await page.getByRole("button", { name: "Switch role" }).click();
  await page.getByRole("heading", { name: "Kitchen permissions" }).waitFor();
  await capture("staff-kitchen");
  await page.getByRole("button", { name: "End demo" }).click();
  await page.getByText("Try it as a visitor").waitFor();
  for (const [name, route] of [
    ["locations", "/locations/"],
    ["location-paris", "/location/paris/"],
  ]) {
    await page.goto(origin + route);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await capture(name);
  }
}

async function content(page, capture) {
  for (const [name, route] of [
    ["menu", "/menu/"],
    ["home", "/"],
    ["contact", "/contact/"],
  ]) {
    await page.goto(origin + route, { waitUntil: "networkidle" });
    await capture(name);
  }
  await startDemo(page);
  await page.goto(`${origin}/admin/menu/`);
  await page.getByRole("button", { name: "Mark sold out Hearth bread" }).click();
  await page.getByText("Hearth bread is sold out.").waitFor();
  await capture("staff-menu");
  await page.getByRole("button", { name: "Edit Dry-aged beef ribeye" }).click();
  await page.getByLabel("Price, £").fill("49.50");
  await capture("staff-dish");
  await page.getByRole("button", { name: "Save to the draft" }).click();
  await page.getByText("Dry-aged beef ribeye saved to the draft.").waitFor();
  await page.getByRole("button", { name: "Publish the draft" }).click();
  await page.getByText("Published.", { exact: true }).waitFor();
  await page.goto(`${origin}/admin/cms/`);
  await page.getByLabel("Main heading", { exact: true }).waitFor();
  await capture("staff-website");
  await page.getByRole("button", { name: "Contact and questions" }).click();
  await page.getByLabel("Entry 1, heading").waitFor();
  await capture("staff-website-questions");
  await page.goto(`${origin}/admin/activity/`);
  await page.getByText("Menu: version 2 published").waitFor();
  await capture("staff-changes");
}

/** The next date on which the seeded restaurants are open, at least three days ahead. */
function openDate() {
  const date = new Date(Date.now() + 3 * 86_400_000);
  while ([1, 2].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

async function fillGuest(page) {
  await page.getByLabel("Name").fill("Ines Moreau");
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
}

async function bookings(page, capture) {
  const date = openDate();
  const request = `location=paris&guests=2&date=${date}`;
  await page.goto(`${origin}/reservations/?location=paris`);
  await page.getByLabel("Date").waitFor();
  await capture("book-1-request");
  await page.goto(`${origin}/reservations/?${request}`);
  await page.getByRole("radio", { name: "19:00" }).check();
  await capture("book-2-times");
  await page.getByRole("button", { name: "Continue with 19:00" }).click();
  await page.getByRole("heading", { name: "Your details" }).waitFor();
  await fillGuest(page);
  await page.getByLabel(/^Anything we should know/).fill("A quiet table, if there is one.");
  await capture("book-3-details");
  await page.getByRole("button", { name: "Review the booking" }).click();
  await page.getByRole("heading", { name: "Check and book" }).waitFor();
  await capture("book-4-review");
  await page.getByRole("button", { name: "Book this table" }).click();
  await page.getByRole("heading", { name: "Your table is booked" }).waitFor();
  await page.evaluate(() => (document.querySelector("#link").value = "Private link, hidden here"));
  await capture("book-5-booked");
  await page.getByRole("button", { name: "Change date, time or guests" }).click();
  await page.getByRole("radio", { name: "20:00" }).check();
  await capture("book-6-change");
  await page.goto(`${origin}/private-dining/`);
  await page.getByRole("button", { name: "Send inquiry" }).waitFor();
  await capture("inquiry");

  await startDemo(page);
  await capture("staff-overview");
  await page.goto(`${origin}/admin/reservations/`);
  await page.getByRole("button", { name: "week", exact: true }).click();
  await page
    .getByRole("button", { name: /Sample/ })
    .first()
    .waitFor();
  const day = page
    .getByRole("listitem")
    .filter({ hasText: "Sample" })
    .first()
    .getByRole("heading", { level: 2 });
  await capture("staff-week");
  await day.getByRole("button").click();
  await page.getByRole("heading", { name: "Bookings", exact: true }).waitFor();
  await capture("staff-day");
  await page.getByRole("region", { name: "Bookings" }).getByRole("button").first().click();
  await page.getByRole("dialog").getByRole("heading", { name: "History" }).waitFor();
  await capture("staff-booking");
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await page.getByRole("button", { name: "Save the change" }).waitFor();
  await capture("staff-move");
  const at = await page.locator("#booking-date").inputValue();
  await page.goto(`${origin}/admin/floor/`);
  await page.getByLabel("Show the floor at").fill(`${at}T20:45`);
  await page
    .getByText(/^Confirmed: Sample/)
    .first()
    .waitFor();
  await page.getByText("Arrange the floor").click();
  await capture("staff-floor");
  await page.getByRole("button", { name: "Table T2" }).click();
  await page.getByRole("dialog").getByRole("heading", { name: "Edit the table" }).waitFor();
  await capture("staff-table");
  await page.goto(`${origin}/admin/waitlist/`);
  await page.getByRole("button", { name: "Offer a table" }).click();
  await page.getByLabel("Minutes to answer").waitFor();
  await capture("staff-waitlist");
  await page.goto(`${origin}/admin/events/`);
  await page.getByRole("heading", { name: "Private dining" }).waitFor();
  await capture("staff-inquiries");
  await page.goto(`${origin}/admin/settings/`);
  await page.getByRole("button", { name: "Add the closure" }).waitFor();
  await capture("staff-settings");
}

async function orders(page, capture) {
  const docket = page.getByRole("region", { name: "Your order" });
  const details = async () => {
    await page.getByLabel("Name", { exact: true }).fill("Ines Moreau");
    await page.getByLabel(/^These details are invented/).check();
  };
  await page.goto(`${origin}/order/?location=london`);
  await page.getByRole("button", { name: "Add Hearth bread" }).waitFor();
  await capture("order-empty");
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await page.getByRole("button", { name: "Add Ember-roasted beetroot" }).click();
  await page
    .getByRole("button", { name: /^Choose for/ })
    .first()
    .click();
  await docket.getByText("Total", { exact: true }).waitFor();
  await capture("order-menu");
  await docket.getByRole("link", { name: /^Continue with/ }).click();
  await page.getByLabel("Pickup day").selectOption({ index: 6 });
  await page.getByRole("radio").nth(5).check();
  await details();
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await capture("order-checkout");
  await page.getByRole("button", { name: /^Place the order/ }).click();
  await page.getByRole("heading", { name: "Your order is with the restaurant" }).waitFor();
  await capture("order-sent");

  await startDemo(page);
  await page.goto(`${origin}/admin/orders/`);
  await page
    .getByRole("button", { name: /^Accept/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: /^Start cooking/ })
    .first()
    .waitFor();
  await capture("staff-orders");
  await page.getByRole("region", { name: "In the kitchen" }).getByRole("button").first().click();
  await page.getByRole("dialog").getByRole("heading", { name: "History" }).waitFor();
  await capture("staff-order");
  await page.goto(`${origin}/admin/ordering/`);
  const card = page.getByRole("link", { name: /^Open the menu for table F1/ });
  await card.waitFor();
  await capture("staff-ordering");
  await page.goto(new URL(await card.getAttribute("href"), origin).href);
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await docket.getByText("Total", { exact: true }).waitFor();
  await capture("table-menu");
  await docket.getByRole("link", { name: /^Continue with/ }).click();
  await details();
  await page.getByRole("button", { name: /^Place the order/ }).click();
  await page.getByRole("heading", { name: "Your order is with the restaurant" }).waitFor();
  await page.goto(`${origin}/admin/orders/`);
  const row = page.getByRole("listitem").filter({ hasText: "Ines Moreau" });
  for (const step of ["Accept", "Start cooking"]) {
    await row.getByRole("button", { name: new RegExp(`^${step}`) }).click();
  }
  await row.getByRole("button", { name: /^Mark as ready/ }).waitFor();
  await page.goto(`${origin}/order/status/`);
  await page.getByRole("heading", { name: "Your order is being cooked" }).waitFor();
  await capture("table-progress");
}

async function till(page, capture) {
  const table = (code) => page.getByRole("button", { name: new RegExp(`^${code} `) });
  await startDemo(page);
  await page.goto(`${origin}/admin/orders/`);
  await page
    .getByRole("button", { name: /^Accept/ })
    .first()
    .click();
  await page.goto(`${origin}/admin/pos/`);
  await table("T1").click();
  await page.getByRole("button", { name: /^Hearth bread/ }).click();
  await page.getByRole("button", { name: /^Hearth bread/ }).click();
  await page.getByRole("button", { name: /^Ember-roasted beetroot/ }).click();
  await page.getByLabel("Guests, optional").fill("3");
  await page.getByRole("button", { name: "Send 3 dishes to the kitchen" }).waitFor();
  await capture("till-new-order");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Send 3 dishes to the kitchen" }).click();
  await page.getByText("3 dishes sent to the kitchen.").waitFor();
  await page.getByText("Equal shares").click();
  await page.getByRole("button", { name: /^Record £.* by card$/ }).click();
  await page.getByText(/recorded as paid by card/).waitFor();
  await page.getByText("Cash", { exact: true }).click();
  await page.getByLabel("Cash received, optional").fill("20");
  await capture("till-bill");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "All tables" }).click();
  await table("T1").waitFor();
  await capture("till-tables");
  await page.goto(`${origin}/admin/kitchen/`);
  await page.getByText("Table T1").waitFor();
  await page
    .getByRole("region", { name: /^Cooking/ })
    .getByRole("checkbox")
    .first()
    .check();
  await capture("kitchen");
  await page.getByRole("button", { name: /^Ready, Table F2/ }).click();
  await page.getByRole("button", { name: /^Served, Table F2/ }).click();
  await page.goto(`${origin}/admin/pos/`);
  await table("F2").click();
  await page.getByRole("button", { name: /^Record £.* by card$/ }).click();
  await page.getByRole("button", { name: "Close the bill" }).click();
  await page.getByRole("heading", { name: "Receipt, Table F2" }).waitFor();
  await capture("till-receipt");
}

async function stock(page, capture) {
  await startDemo(page);
  await page.goto(`${origin}/admin/inventory/`);
  await page.getByRole("button", { name: "Walnuts" }).click();
  await page.getByLabel("Amount wasted").fill("50");
  await page.getByLabel("Reason").fill("Spilled");
  await page.getByRole("button", { name: "Record the waste" }).click();
  await page.getByText("Waste of Walnuts recorded.").waitFor();
  await capture("stock");
  await page.getByRole("button", { name: "Beef ribeye" }).click();
  await page.getByText(/^Order accepted/).waitFor();
  await capture("stock-ingredient");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Recipes" }).click();
  await capture("stock-recipes");
  await page.getByRole("button", { name: "Dry-aged beef ribeye" }).click();
  await capture("stock-recipe");
  await page.goto(`${origin}/admin/suppliers/`);
  await page.getByRole("button", { name: "New purchase" }).waitFor();
  await capture("suppliers");
  await page.getByRole("region", { name: "Open purchases" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Add to the stock" }).waitFor();
  await capture("suppliers-delivery");
}

async function money(page, capture) {
  await startDemo(page);
  await page.goto(`${origin}/admin/offers/`);
  await page.getByRole("button", { name: /^EMBER10/ }).waitFor();
  await capture("offers");
  await page.getByRole("button", { name: /^EMBER10/ }).click();
  await page.getByLabel("Code", { exact: true }).waitFor();
  await capture("offers-edit");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New voucher" }).click();
  await page.getByLabel(/^Amount/).fill("20");
  await page.getByRole("button", { name: "Issue the voucher" }).click();
  await page.getByText("The voucher is ready.").waitFor();
  const code = await page.getByText(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/).innerText();
  await capture("offers-voucher");
  await page.getByRole("button", { name: "I have copied it" }).click();
  await page.goto(`${origin}/admin/payments/`);
  await page.getByRole("button", { name: /^Deposit / }).click();
  await page.getByRole("button", { name: "Give it back, simulated" }).waitFor();
  await capture("payments-deposit");
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: /^Declined/ }).check();
  await page.getByText("The next answer is: declined.").waitFor();
  await capture("payments");

  await page.goto(`${origin}/admin/access/`);
  await page
    .getByRole("link", { name: /order/i })
    .filter({ hasText: /guest|page/i })
    .first()
    .click();
  await page.getByRole("heading", { name: "Order for pickup" }).waitFor();
  await page.getByRole("button", { name: /^Add Ember-roasted beetroot/ }).click();
  await page.getByRole("button", { name: /with code EMBER10$/ }).click();
  await page.getByRole("button", { name: "Remove the code" }).waitFor();
  await capture("order-offer");
  await page.getByRole("link", { name: /^Continue with/ }).click();
  await page.getByLabel("Pickup day").selectOption({ index: 6 });
  await page.getByRole("radio").first().check();
  await page.getByLabel("Name", { exact: true }).fill("Ines Moreau");
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
  await page.getByRole("button", { name: /^Place the order/ }).click();
  await page.getByRole("button", { name: /^Pay £/ }).click();
  await page.getByText(/^The payment was declined/).waitFor();
  await capture("order-declined");
  await page.getByRole("button", { name: "Pay with a voucher" }).click();
  await page.getByLabel("Voucher code").fill(code);
  await page.getByRole("button", { name: "Use it" }).click();
  await page.getByText("Nothing is left to pay online.").waitFor();
  await capture("order-paid");
}

/** The pages in Dutch, a Dutch booking, and what staff see of the message about it. */
async function messages(page, capture) {
  await startDemo(page);
  await page.getByRole("link", { name: "Book a table as a guest" }).click();
  await page.getByText("This books in your private demo.").waitFor();
  const booking = page.url();
  await page.goto(`${origin}/`);
  if (!(await page.getByRole("button", { name: "Nederlands" }).isVisible())) {
    await page.getByRole("button", { name: "Open navigation" }).click();
  }
  await page.getByRole("button", { name: "Nederlands" }).click();
  await page.getByRole("heading", { name: "Waar vuur en finesse elkaar vinden." }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Waar vuur en finesse elkaar vinden." }).waitFor();
  await capture("nl-home");
  await page.goto(`${origin}/menu/`);
  await page.getByRole("heading", { name: "Van het vuur", exact: true }).waitFor();
  await capture("nl-menu");
  await page.goto(`${booking}&guests=2&date=${openDate()}`);
  await page.getByRole("radio", { name: "18:00" }).check();
  await capture("nl-booking-times");
  await page.getByRole("button", { name: "Verder met 18:00" }).click();
  await page.getByLabel("Naam", { exact: true }).fill("Ines Moreau");
  await page.getByLabel("E-mailadres").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^Deze gegevens zijn verzonnen/).check();
  await page.getByRole("button", { name: "Reservering controleren" }).click();
  await page.getByRole("button", { name: "Deze tafel reserveren" }).click();
  await page.getByRole("heading", { name: "Uw tafel is gereserveerd" }).waitFor();
  await capture("nl-booked");
  // The job runs every minute.
  await page.goto(`${origin}/admin/notifications/`);
  const dutch = page.getByText(/^Uw tafel bij .* is bevestigd$/);
  await dutch.first().waitFor({ timeout: 90_000 });
  await capture("messages");
  await page.getByRole("button", { name: "Booking confirmation" }).first().click();
  await page.getByText("In Dutch, a draft translation.").waitFor();
  await capture("messages-dutch");
}

async function reports(page, capture) {
  await startDemo(page);
  await page.goto(`${origin}/admin/analytics/`);
  await page.getByRole("heading", { name: "Money taken by day" }).waitFor();
  await capture("reports");
  await page.getByLabel("Period", { exact: true }).selectOption("90");
  await page.getByLabel("Restaurants", { exact: true }).selectOption("EUR");
  await page.getByRole("heading", { name: "Money taken by week" }).waitFor();
  await page.getByText("Every day as a table").click();
  await page.getByRole("slider").first().focus();
  await capture("reports-euros");
}
