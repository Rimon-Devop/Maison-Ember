import type { Browser, Page } from "@playwright/test";
import type { Client } from "pg";
import {
  dayAhead,
  newRestaurant,
  openKitchen,
  retire,
  type TestRestaurant,
} from "../integration/booking-support";
import { fromAddress, hire, newAddress, newPerson, openDatabase } from "../integration/support";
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

const GUEST = "Ines Moreau";
const day = dayAhead(3);
const CODE = /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/;

async function shop() {
  const place = await newRestaurant(db, { T1: [1, 4], T2: [1, 4] }, { hours: [0, 1440] });
  await openKitchen(db, place);
  return place;
}
async function asGuest(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  const errors = watch(page);
  const address = newAddress();
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
  return { page, errors };
}
async function work(
  browser: Browser,
  role: "manager" | "server" | "cashier",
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
async function fillGuest(page: Page) {
  await page.getByLabel("Name", { exact: true }).fill(GUEST);
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
}
/** Loses the answer to the next call, after the server has done the work. */
const loseAnswer = (page: Page, name: string) =>
  page.route(
    `**/rpc/${name}`,
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
/** Creates a voucher on screen and returns its code. */
async function newVoucher(page: Page, amount: string) {
  await page.getByRole("button", { name: "New voucher" }).click();
  await page.getByLabel(/^Amount/).fill(amount);
  await page.getByRole("button", { name: "Issue the voucher" }).click();
  const code = await page.getByText(CODE).innerText();
  await page.getByRole("button", { name: "I have copied it" }).click();
  return code;
}

test("a group pays a deposit once, even when the answer gets lost, and gets it back", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const place = await shop();
  const manager = await work(browser, "manager", place, "Payments");
  const desk = manager.page;
  await expect(desk.getByText("None yet.")).toBeVisible();
  // Test answers exist only in a demo.
  await expect(desk.getByText("Test answers")).toHaveCount(0);
  await desk.getByLabel("For each guest, €").fill("500");
  await desk.getByRole("button", { name: "Save the deposit rule" }).click();
  await expect(desk.getByText("Enter 0 to 100 for each guest.")).toBeVisible();
  await desk.getByLabel("For each guest, €").fill("12.50");
  await desk.getByLabel("From how many guests").fill("3");
  await desk.getByRole("button", { name: "Save the deposit rule" }).click();
  await expect(desk.getByText("Deposit rule saved. It counts for new bookings.")).toBeVisible();

  const { page, errors } = await asGuest(browser);
  await page.goto(`reservations/?location=${place.slug}&guests=3&date=${day}`);
  await page.getByRole("radio", { name: "19:00" }).check();
  await page.getByRole("button", { name: "Continue with 19:00" }).click();
  await fillGuest(page);
  await page.getByRole("button", { name: "Review the booking" }).click();
  await expect(page.getByText(/leaves a deposit of €37\.50/)).toBeVisible();
  await page.getByRole("button", { name: "Hold the table and pay" }).click();
  await expect(page.getByRole("heading", { name: "Your table is held" })).toBeVisible();
  await expect(
    page.getByText(/^Pay the deposit before .* (9|10) minutes are left\.$/),
  ).toBeVisible();
  await checkPage(page);

  await loseAnswer(page, "pay");
  await page.getByRole("button", { name: "Pay €37.50" }).click();
  await expect(page.getByText(/^No answer came/)).toBeVisible();
  await page.getByRole("button", { name: "Send again, €37.50" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  await expect(page.getByText("Your deposit is paid.")).toBeVisible();
  const deposit = page.getByRole("region", { name: "Deposit" });
  await expect(deposit).toContainText("Paid online, simulated€37.50");

  await desk.reload();
  const row = desk.getByRole("listitem").filter({ hasText: "Deposit" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Paid");

  await page.getByRole("button", { name: "Cancel the booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is cancelled" })).toBeVisible();
  await expect(deposit).toContainText("Given back, simulated−€37.50");
  await desk.reload();
  await expect(row).toContainText("Given back");
  await row.getByRole("button").click();
  await expect(desk.getByText("Nothing is left here.")).toBeVisible();
  await expect(desk.getByRole("button", { name: "Give it back, simulated" })).toHaveCount(0);
  expect([...errors, ...manager.errors]).toEqual([]);
});

test("an offer and a voucher pay for a pickup order, and the till takes the rest", async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const place = await shop();
  const manager = await work(browser, "manager", place, "Offers and vouchers");
  const desk = manager.page;
  await desk.getByRole("button", { name: "New offer" }).click();
  await desk.getByRole("button", { name: "Save the offer" }).click();
  await expect(desk.getByText("Use 4 to 20 letters and digits.")).toBeVisible();
  await desk.getByLabel("Code", { exact: true }).fill("plain25");
  await desk.getByLabel("What guests read").fill("A quarter off the plain dish");
  await desk.getByLabel("Percent off").fill("25");
  await desk.getByRole("radio", { name: "Only these" }).check();
  await desk.getByRole("button", { name: "Save the offer" }).click();
  await expect(desk.getByText("Choose at least one dish.")).toBeVisible();
  await desk.getByRole("checkbox", { name: "Plain dish" }).check();
  await desk.getByRole("checkbox", { name: "Show it to guests while they order" }).check();
  await desk.getByRole("button", { name: "Save the offer" }).click();
  await expect(desk.getByText("Offer PLAIN25 saved.")).toBeVisible();
  const code = await newVoucher(desk, "5");
  await expect(desk.getByRole("button", { name: `Ending in ${code.slice(-4)}` })).toBeVisible();
  // Only the end of the code is shown from now on.
  await expect(desk.getByText(CODE)).toHaveCount(0);

  const { page, errors } = await asGuest(browser);
  await page.goto(`order/?location=${place.slug}`);
  await page.getByRole("button", { name: "Add Plain dish" }).click();
  await page.getByLabel("Offer code, optional").fill("nonsense");
  await page.getByRole("button", { name: "Use it" }).click();
  await expect(page.getByText("This code is not an offer of this restaurant.")).toBeVisible();
  await page
    .getByRole("button", { name: "A quarter off the plain dish, with code PLAIN25" })
    .click();
  const docket = page.getByRole("region", { name: "Your order" });
  await expect(docket).toContainText("−€2.50");
  await expect(docket).toContainText("€7.50");
  await docket.getByRole("link", { name: /^Continue with/ }).click();
  await page.getByLabel("Pickup day").selectOption(day);
  await page.getByRole("radio", { name: "12:00" }).check();
  await fillGuest(page);
  await page.getByRole("button", { name: "Place the order, €7.50" }).click();
  const payment = page.getByRole("region", { name: "Payment" });
  await payment.getByRole("button", { name: "Pay with a voucher" }).click();
  await payment.getByLabel("Voucher code").fill("AAAA-BBBB-CCCC-DDDD");
  await payment.getByRole("button", { name: "Use it" }).click();
  await expect(payment.getByText(/not a voucher/)).toBeVisible();
  await payment.getByLabel("Voucher code").fill(code.toLowerCase());
  await payment.getByRole("button", { name: "Use it" }).click();
  await expect(payment).toContainText(`Paid with the voucher ending in ${code.slice(-4)}€5.00`);
  await expect(payment.getByRole("button", { name: "Pay €2.50" })).toBeVisible();
  await checkPage(page);

  await open(desk, "Orders");
  await desk
    .getByRole("listitem")
    .filter({ hasText: GUEST })
    .getByRole("button", { name: /^Accept/ })
    .click();
  await open(desk, "Till");
  await desk.getByRole("button", { name: new RegExp(GUEST) }).click();
  await expect(desk.getByText("Taken off: A quarter off the plain dish")).toBeVisible();
  await expect(desk.getByText(`Paid with a voucher ending in ${code.slice(-4)}`)).toBeVisible();
  await desk.getByRole("button", { name: "Record €2.50 by card" }).click();
  await expect(desk.getByText("€2.50 recorded as paid by card.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Nothing is left to pay online.")).toBeVisible();
  expect([...errors, ...manager.errors]).toEqual([]);
});

test("the till takes a voucher once, and only a manager gives a discount", async ({ browser }) => {
  test.setTimeout(150_000);
  const place = await shop();
  const manager = await work(browser, "manager", place, "Offers and vouchers");
  const desk = manager.page;
  const code = await newVoucher(desk, "6");

  const server = await work(browser, "server", place, "Till");
  await server.page.getByRole("button", { name: /^T2 / }).click();
  await server.page.getByRole("button", { name: /^Plain dish/ }).click();
  await server.page.getByRole("button", { name: "Offer code" }).click();
  await expect(server.page.getByLabel(/your own discount/)).toHaveCount(0);
  await expect(server.page.getByRole("link", { name: "Payments", exact: true })).toHaveCount(0);

  await open(desk, "Till");
  await desk.getByRole("button", { name: /^T1 / }).click();
  await desk.getByRole("button", { name: /^Plain dish/ }).click();
  await desk.getByRole("button", { name: "Offer or discount" }).click();
  await desk.getByLabel(/your own discount/).fill("20");
  await desk.getByRole("button", { name: "Give this discount" }).click();
  await expect(desk.getByText("Give a reason. It is on the record.")).toBeVisible();
  await desk.getByLabel("Reason for the discount").fill("Waited too long");
  await desk.getByRole("button", { name: "Give this discount" }).click();
  await expect(desk.getByText("20% off: Waited too long")).toBeVisible();
  await expect(desk.getByText("−€2.00")).toBeVisible();
  await desk.getByRole("button", { name: "Send 1 dish to the kitchen" }).click();
  await expect(desk.getByText("Taken off: Waited too long")).toBeVisible();

  const pay = desk.getByRole("form", { name: "Take a payment" });
  await pay.getByText("Voucher", { exact: true }).click();
  await pay.getByLabel("Voucher code").fill(code);
  await pay.getByRole("button", { name: "Check it" }).click();
  await expect(pay).toContainText(`Voucher ending in ${code.slice(-4)}, €6.00 left`);
  await loseAnswer(desk, "add_payment");
  await pay.getByRole("button", { name: "Record €6.00 with a voucher" }).click();
  await expect(desk.getByText("€2.00", { exact: true }).first()).toBeVisible();
  await expect(desk.getByText(`Paid with a voucher ending in ${code.slice(-4)}`)).toHaveCount(1);
  await open(desk, "Offers and vouchers");
  await expect(desk.getByText("€0.00 of €6.00. Used up")).toBeVisible();
  await open(desk, "Changes");
  await expect(desk.getByText(/20% taken off$/)).toBeVisible();
  await expect(desk.getByText(`Voucher ending in ${code.slice(-4)} issued`)).toBeVisible();
  expect([...server.errors, ...manager.errors]).toEqual([]);
});

test("a guest keeps a voucher in the account", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const place = await shop();
  const { page: desk } = await work(browser, "manager", place, "Offers and vouchers");
  const code = await newVoucher(desk, "40");
  const person = await newPerson("ines");
  await signIn(page, person.email, person.password);
  const mine = page.getByRole("region", { name: "Your vouchers" });
  await mine.getByLabel("Voucher code").fill("wrong");
  await mine.getByRole("button", { name: "Add the voucher" }).click();
  await expect(mine.getByText(/not a voucher/)).toBeVisible();
  await mine.getByLabel("Voucher code").fill(code);
  await mine.getByRole("button", { name: "Add the voucher" }).click();
  await expect(mine).toContainText(`Voucher ending in ${code.slice(-4)}`);
  await expect(mine).toContainText("€40.00 left");
  await checkPage(page);
});

test("in a demo a payment is declined, then slow, and is never paid twice", async ({ page }) => {
  test.setTimeout(120_000);
  await startDemo(page);
  await open(page, "Payments");
  await page.getByRole("radio", { name: /^Declined/ }).check();
  await expect(page.getByText("The next answer is: declined.")).toBeVisible();
  await page.goto("admin/access/");
  await page.getByRole("link", { name: "Order for pickup as a guest" }).click();
  await page.getByRole("button", { name: "Add Hearth bread" }).click();
  await page
    .getByRole("region", { name: "Your order" })
    .getByRole("link", { name: /^Continue with/ })
    .click();
  await page.getByLabel("Pickup day").selectOption({ index: 6 });
  await page.getByRole("radio").first().check();
  await fillGuest(page);
  await page.getByRole("button", { name: "Place the order, £8.00" }).click();
  await page.getByRole("button", { name: "Pay £8.00" }).click();
  await expect(page.getByText(/^The payment was declined\. Nothing was paid/)).toBeVisible();

  await page.goto("admin/payments/");
  await expect(page.getByText("Declined", { exact: true }).last()).toBeVisible();
  await page.getByRole("radio", { name: /^Slow/ }).check();
  await expect(page.getByText("The next answer is: slow.")).toBeVisible();
  await page.goto("order/status/");
  await page.getByRole("button", { name: "Pay £8.00" }).click();
  await expect(page.getByText("Do not pay again.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay £/ })).toHaveCount(0);
  await expect(page.getByText("Nothing is left to pay online.")).toBeVisible({ timeout: 45_000 });
});

test("payment and offer pages fit and pass axe from 320 to 1920px", async ({ page }) => {
  test.setTimeout(120_000);
  await startDemo(page);
  const sizes = [320, 390, 768, 1440, 1920];
  const everywhere = async () => {
    for (const width of sizes) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
  };
  await page.goto("admin/payments/");
  await page.getByRole("radio", { name: /^Declined/ }).waitFor();
  await everywhere();
  await page.getByRole("button", { name: /^Deposit / }).click();
  await everywhere();
  await page.goto("admin/offers/");
  await page.getByRole("button", { name: /^EMBER10/ }).click();
  await expect(page.getByRole("radio", { name: "Only these" })).toBeChecked();
  await everywhere();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Ending in/ }).click();
  await expect(page.getByText(/^Issued in London/)).toBeVisible();
  await everywhere();
});
