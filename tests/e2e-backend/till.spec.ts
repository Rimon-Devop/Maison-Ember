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

async function shop(tables: Record<string, [number, number]> = { T1: [1, 4], T2: [1, 4] }) {
  const place = await newRestaurant(db, tables, { hours: [0, 1440] });
  return { place, dishes: await openKitchen(db, place) };
}
async function work(
  browser: Browser,
  role: "manager" | "server" | "kitchen" | "cashier",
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
const table = (page: Page, code: string) =>
  page.getByRole("button", { name: new RegExp(`^${code} `) });
const column = (page: Page, title: string) =>
  page.getByRole("region", { name: new RegExp(`^${title}`) });
const pay = (page: Page) => page.getByRole("form", { name: "Take a payment" });

test("a table orders, the kitchen cooks, the guests split the bill and it closes", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { place } = await shop();
  const [server, kitchen, cashier] = await Promise.all([
    work(browser, "server", place, "Till"),
    work(browser, "kitchen", place, "Kitchen"),
    work(browser, "cashier", place, "Till"),
  ]);
  const till = server.page;
  await table(till, "T1").click();
  await expect(till.getByRole("heading", { name: "Table T1" })).toBeFocused();
  await till.getByRole("button", { name: /^Plain dish/ }).click();
  await till.getByRole("button", { name: /^Plain dish/ }).click();
  await till.getByRole("button", { name: /^Steak/ }).click();
  const drawer = till.getByRole("dialog", { name: "Steak" });
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer.getByText("Choose one.")).toBeVisible();
  await drawer.getByRole("radio", { name: /^Fries/ }).check();
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await till.getByRole("button", { name: "Add a note to Plain dish" }).click();
  await till.getByLabel("Note for Plain dish").fill("No salt");
  await till.getByLabel("Guests, optional").fill("3");
  await expect(till.getByText("€42.50")).toBeVisible();
  await till.getByRole("button", { name: "Send 3 dishes to the kitchen" }).click();
  await expect(till.getByText("3 dishes sent to the kitchen.")).toBeVisible();
  await expect(till.getByText("Tap a dish on the menu to add it.")).toBeVisible();
  // A server sees the bill, and does not take money.
  await expect(till.getByText("A cashier or a manager takes payments.")).toBeVisible();
  await expect(pay(till)).toHaveCount(0);

  // The ticket appears without a reload.
  const board = kitchen.page;
  const ticket = column(board, "New").getByRole("listitem").filter({ hasText: "Table T1" });
  await expect(ticket).toBeVisible({ timeout: 10_000 });
  await expect(ticket.getByText("No salt")).toBeVisible();
  await expect(ticket.getByText("Fries")).toBeVisible();
  await expect(board.getByText("€")).toHaveCount(0);
  await ticket.getByRole("checkbox", { name: /Plain dish/ }).check();
  await expect(ticket.getByRole("checkbox", { name: /Plain dish/ })).toBeChecked();
  await ticket.getByRole("button", { name: /^Start cooking/ }).click();
  await column(board, "Cooking")
    .getByRole("button", { name: /^Ready, Table T1/ })
    .click();
  const ready = column(board, "Ready").getByRole("listitem").filter({ hasText: "Table T1" });
  await expect(ready.first()).toBeVisible();
  await expect(ready.getByRole("button", { name: /^Served/ })).toHaveCount(0);

  await till.reload();
  await expect(table(till, "T1")).toContainText("Food is ready");
  await table(till, "T1").click();
  await till.getByRole("button", { name: /^Served/ }).click();
  await expect(till.getByText("Served", { exact: true })).toBeVisible();

  // One guest pays for the steak. The other two share what is left, by card and in cash.
  const desk = cashier.page;
  await desk.reload();
  await table(desk, "T1").click();
  await expect(desk.getByText("3 guests")).toBeVisible();
  await pay(desk).getByText("By dish").click();
  await pay(desk).getByRole("checkbox", { name: /Steak/ }).check();
  await desk.getByRole("button", { name: "Record €22.50 by card" }).click();
  await expect(desk.getByText("€22.50 recorded as paid by card.")).toBeVisible();
  await expect(desk.getByText("Steak, paid")).toBeVisible();
  await pay(desk).getByText("Equal shares").click();
  await desk.getByLabel("People still to pay").selectOption("3");
  await expect(desk.getByText("2 of €6.67, then 1 of €6.66.")).toBeVisible();
  await desk.getByLabel("People still to pay").selectOption("2");
  await desk.getByRole("button", { name: "Record €10.00 by card" }).click();
  await expect(desk.getByText("€10.00 recorded as paid by card.")).toBeVisible();
  await pay(desk).getByText("Cash", { exact: true }).click();
  await desk.getByLabel("Cash received, optional").fill("5");
  await desk.getByRole("button", { name: "Record €10.00 by cash" }).click();
  await expect(desk.getByText("Enter at least the amount to pay.")).toBeVisible();
  await desk.getByLabel("Cash received, optional").fill("20");
  await desk.getByRole("button", { name: "Record €10.00 by cash" }).click();
  await expect(desk.getByText("€10.00 recorded as paid by cash. Give back €10.00.")).toBeVisible();
  await desk.getByRole("button", { name: "Close the bill" }).click();
  await expect(desk.getByRole("heading", { name: "Receipt, Table T1" })).toBeFocused();
  await expect(
    desk.getByText("Simulated. No payment was collected. This is not a tax invoice."),
  ).toBeVisible();
  await expect(desk.getByText("Paid by cash, change €10.00")).toBeVisible();
  await desk.getByRole("button", { name: "All tables" }).click();
  await expect(table(desk, "T1")).toContainText("Free");
  await expect(desk.getByRole("region", { name: "Closed today" })).toContainText("Table T1");
  for (const { errors } of [server, kitchen, cashier]) expect(errors).toEqual([]);
});

test("the kitchen keeps its tickets when the connection drops, then catches up", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { place, dishes } = await shop();
  const code = await tableCode(db, place.tables.T2!);
  const { page } = await work(browser, "manager", place, "Kitchen");
  await expect(column(page, "New").getByText("No new tickets.")).toBeVisible();
  await expect(page.getByText(/^Up to date at/)).toBeVisible();

  const first = await order(place.id, [line(dishes.plain)], { p_table: code, p_email: null });
  const accept = (id: string) =>
    db.query(
      "select private.set_order_status(o, 'accepted', 'system', null) from app.orders o where id = $1",
      [id],
    );
  await accept(first.body.id);
  const ticket = page.getByText(first.body.reference);
  await expect(ticket).toBeVisible({ timeout: 10_000 });

  await page.route("**/rpc/**", (route) => route.abort());
  await expect(page.getByText(/^Connection lost\. These tickets are from/)).toBeVisible({
    timeout: 10_000,
  });
  await expect(ticket).toBeVisible();
  // A step without an answer never looks done.
  await page.getByRole("button", { name: /^Start cooking/ }).click();
  await expect(page.getByText(/did not answer as expected/).first()).toBeVisible();
  await expect(column(page, "Cooking").getByText("Nothing is being cooked.")).toBeVisible();

  // Meanwhile one order is cancelled and another arrives.
  const second = await order(place.id, [line(dishes.odd, 2)], { p_table: code, p_email: null });
  await accept(second.body.id);
  await db.query(
    `select private.set_order_status(o, 'cancelled', 'system', 'Guest left') from app.orders o where id = $1`,
    [first.body.id],
  );
  await page.unroute("**/rpc/**");
  await expect(page.getByText(/^Up to date at/)).toBeVisible({ timeout: 10_000 });
  await expect(
    page.getByText(`Stop. Table T2, ${first.body.reference} was cancelled.`),
  ).toBeVisible();
  await expect(column(page, "New").getByText(second.body.reference)).toBeVisible();
  await page.getByRole("button", { name: `Seen, remove ${first.body.reference}` }).click();
  await expect(page.getByText(/^Stop\./)).toHaveCount(0);
});

test("a lost reply never sends a dish twice or takes a payment twice", async ({ browser }) => {
  test.setTimeout(60_000);
  const { place } = await shop();
  const { page } = await work(browser, "manager", place, "Till");
  await page.getByRole("button", { name: "New takeaway" }).click();
  await page.getByRole("button", { name: /^Plain dish/ }).click();
  await page.getByLabel("Name to call, optional").fill("Zofia");
  await page.getByLabel("Ready in, minutes").fill("300");
  await page.getByRole("button", { name: "Send 1 dish to the kitchen" }).click();
  await expect(page.getByText("Enter 0 to 240 minutes.")).toBeVisible();
  await page.getByLabel("Ready in, minutes").fill("20");
  const loseOne = (name: string) =>
    page.route(
      `**/rpc/${name}`,
      async (route) => {
        await route.fetch();
        await route.abort();
      },
      { times: 1 },
    );
  await loseOne("send_till_order");
  await page.getByRole("button", { name: "Send 1 dish to the kitchen" }).click();
  await expect(page.getByText(/do not know if the order arrived/)).toBeVisible();
  await expect(page.getByRole("button", { name: "One more Plain dish" })).toBeDisabled();
  await page.getByRole("button", { name: "Send again" }).click();
  await expect(page.getByRole("heading", { name: "Zofia" })).toBeVisible();

  await pay(page).getByText("Another amount").click();
  await pay(page).getByLabel("Amount", { exact: true }).fill("11");
  await expect(page.getByText("Only €10.00 is still due.")).toBeVisible();
  await pay(page).getByLabel("Amount", { exact: true }).fill("4");
  await loseOne("add_payment");
  await page.getByRole("button", { name: "Record €4.00 by card" }).click();
  await expect(page.getByText(/do not know if this payment was recorded/)).toBeVisible();
  await page.getByRole("button", { name: "Record €4.00 by card" }).click();
  await expect(page.getByText("€4.00 recorded as paid by card.")).toBeVisible();
  const { rows } = await db.query(
    `select (select count(*)::int from app.orders where location_id = $1) orders,
       (select sum(amount_minor)::int from app.tenders where location_id = $1) paid`,
    [place.id],
  );
  expect(rows).toEqual([{ orders: 1, paid: 400 }]);

  // Giving money back needs a reason, and the bill shows it.
  await page.getByRole("button", { name: "Give back the payment of €4.00" }).click();
  await page.getByRole("button", { name: "Record it as given back" }).click();
  await expect(page.getByText("Give a reason of up to 200 characters.")).toBeVisible();
  await page.getByLabel("Reason").fill("Wrong bill");
  await page.getByRole("button", { name: "Record it as given back" }).click();
  await expect(page.getByText("€4.00 recorded as given back.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record €10.00 by card" })).toBeVisible();
  await page.getByRole("button", { name: "Record €10.00 by card" }).click();
  await expect(page.getByRole("button", { name: "Close the bill" })).toBeDisabled();
  await expect(page.getByText("Mark it as collected first.")).toBeVisible();
});

test("two tills on one bill: the second one sees the payment instead of taking it again", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const { place, dishes } = await shop();
  const made = await order(place.id, [line(dishes.plain)], {
    p_table: await tableCode(db, place.tables.T1!),
    p_email: null,
  });
  await db.query(
    "select private.set_order_status(o, 'accepted', 'system', null) from app.orders o where id = $1",
    [made.body.id],
  );
  const [one, two] = await Promise.all([
    work(browser, "cashier", place, "Till"),
    work(browser, "cashier", place, "Till"),
  ]);
  for (const { page } of [one, two]) {
    await table(page, "T1").click();
    await expect(page.getByRole("button", { name: "Record €10.00 by card" })).toBeVisible();
  }
  await one.page.getByRole("button", { name: "Record €10.00 by card" }).click();
  await expect(one.page.getByText("€10.00 recorded as paid by card.")).toBeVisible();
  await two.page.getByRole("button", { name: "Record €10.00 by card" }).click();
  await expect(two.page.getByText("Paid, simulated")).toBeVisible();
  await expect(pay(two.page)).toHaveCount(0);
  const { rows } = await db.query(
    "select count(*)::int n from app.tenders where location_id = $1",
    [place.id],
  );
  expect(rows[0].n).toBe(1);

  await one.page.getByLabel("Move to another table").selectOption({ label: "T2" });
  await one.page.getByRole("button", { name: "Move", exact: true }).click();
  await expect(one.page.getByRole("heading", { name: "Table T2" })).toBeVisible();
});

test("a demo visitor cooks and takes a payment in their own copy", async ({ page }) => {
  test.setTimeout(60_000);
  await startDemo(page);
  await open(page, "Kitchen");
  await column(page, "Cooking")
    .getByRole("button", { name: /^Ready, Table F2/ })
    .click();
  await column(page, "Ready")
    .getByRole("button", { name: /^Served, Table F2/ })
    .click();
  await expect(page.getByRole("region", { name: "Out in the last half hour" })).toContainText(
    "Table F2",
  );
  await open(page, "Till");
  await table(page, "F2").click();
  await page.getByRole("button", { name: /^Record £.* by card$/ }).click();
  await page.getByRole("button", { name: "Close the bill" }).click();
  await expect(page.getByRole("heading", { name: "Receipt, Table F2" })).toBeVisible();
});

test("till and kitchen fit and pass axe from 320 to 1920px", async ({ browser }) => {
  test.setTimeout(150_000);
  const { place, dishes } = await shop({ T1: [1, 4], T2: [1, 4], F1: [2, 6] });
  const made = await order(
    place.id,
    [line(dishes.steak, 2, [dishes.extra], "One rare, one well done"), line(dishes.odd, 3)],
    { p_table: await tableCode(db, place.tables.T1!), p_email: null, p_note: "Bring together" },
  );
  await db.query(
    "select private.set_order_status(o, 'accepted', 'system', null) from app.orders o where id = $1",
    [made.body.id],
  );
  const { page, errors } = await work(browser, "manager", place, "Till");
  const each = async () => {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
  };
  await expect(table(page, "T1")).toContainText("In the kitchen");
  await each();
  await table(page, "T1").click();
  await page.getByRole("button", { name: /^Plain dish/ }).click();
  await expect(page.getByRole("button", { name: "Send 1 dish to the kitchen" })).toBeVisible();
  await pay(page).getByText("By dish").click();
  await each();
  // On a phone the three parts are steps.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Order (1)" }).click();
  await expect(pay(page)).toBeHidden();
  await checkPage(page);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send 1 dish to the kitchen" })).toBeHidden();
  await checkPage(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Show the receipt" }).click();
  await each();
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "Kitchen");
  await expect(column(page, "New").getByText("One rare, one well done")).toBeVisible();
  await each();
  expect(errors).toEqual([]);
});
