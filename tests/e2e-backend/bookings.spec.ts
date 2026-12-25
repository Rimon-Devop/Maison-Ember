import type { Page } from "@playwright/test";
import type { Client } from "pg";
import {
  book,
  dayAhead,
  join,
  newRestaurant,
  overlaps,
  retire,
  times,
} from "../integration/booking-support";
import { fromAddress, hire, newAddress, newPerson, openDatabase } from "../integration/support";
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
  expect(await overlaps(db)).toBe(0);
  await retire(db);
  await db.end();
});

const day = dayAhead(4);
const GUEST = "Ines Moreau";

/** Each guest comes from its own address, because one address may book only a few times an hour. */
async function asGuest(page: Page) {
  const address = newAddress();
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.continue({ headers: { ...route.request().headers(), ...fromAddress(address) } }),
  );
}
async function fillGuest(page: Page, name = GUEST) {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Email").fill("ines.moreau@example.invalid");
  await page.getByLabel(/^These details are invented/).check();
}
const requestFor = (slug: string, guests = 2, date = day) =>
  `reservations/?location=${slug}&guests=${guests}&date=${date}`;

async function toReview(page: Page, slug: string, time: string, guests = 2) {
  await page.goto(requestFor(slug, guests));
  await page.getByRole("radio", { name: time }).check();
  await page.getByRole("button", { name: `Continue with ${time}` }).click();
  await fillGuest(page);
  await page.getByRole("button", { name: "Review the booking" }).click();
  await expect(page.getByRole("heading", { name: "Check and book" })).toBeFocused();
}

/** Signs in a new member of staff on screen and opens one section. */
async function work(page: Page, role: "manager" | "host", slug: string, section: string) {
  const person = await newPerson(role);
  await hire(db, person, role, slug, false, false);
  await enterStaffArea(page, person);
  if (role === "manager") await setUpApp(page);
  await open(page, section);
}

test("a guest books, changes and cancels with the private link, and staff see each step", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2], F1: [2, 4] });
  await asGuest(page);
  await page.goto(`reservations/?location=${place.slug}`);
  await page.getByLabel("Date").fill(day);
  await page.getByRole("button", { name: "See times" }).click();
  await page.getByRole("radio", { name: "19:00" }).check();
  await page.getByRole("button", { name: "Continue with 19:00" }).click();

  // Missing details are named beside their fields.
  await page.getByRole("button", { name: "Review the booking" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(page.getByText("Enter an email address such as name@example.com.")).toBeVisible();
  await expect(page.getByText("Confirm this to continue.")).toBeVisible();
  await fillGuest(page);
  await page.getByRole("button", { name: "Review the booking" }).click();
  await expect(page.getByText(GUEST)).toBeVisible();
  expect(page.url()).not.toContain("Moreau");
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  const link = await page.getByLabel("Private link").inputValue();
  expect(page.url()).not.toContain("booking=");

  const staff = await (await browser.newContext()).newPage();
  const errors = watch(staff);
  await work(staff, "manager", place.slug, "Reservations");
  await staff.getByLabel("Date", { exact: true }).fill(day);
  const list = staff.getByRole("region", { name: "Bookings", exact: true });
  await expect(list.getByText("2 guests, T1")).toBeVisible();

  // The link opens the booking in a browser that has never seen it.
  const other = await (await browser.newContext()).newPage();
  await asGuest(other);
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  expect(new URL(other.url()).hash).toBe("");
  await other.reload();
  await other.getByRole("button", { name: "Change date, time or guests" }).click();
  await other
    .getByRole("form", { name: "Change the booking" })
    .getByLabel("Guests")
    .selectOption("4");
  await other.getByRole("radio", { name: "20:30" }).check();
  await other.getByRole("button", { name: "Change to 20:30" }).click();
  await expect(other.getByText("Your booking has been changed.")).toBeVisible();
  await expect(other.getByText("4 guests")).toBeVisible();

  // The first page is out of date now, so its change is refused and nothing is overwritten.
  await page.getByRole("button", { name: "Cancel the booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(page.getByRole("alert").first()).toContainText("changed");
  await page.getByRole("button", { name: "Load the latest version" }).click();
  await page.getByRole("button", { name: "Cancel the booking" }).click();
  await page.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(page.getByRole("heading", { name: "Your booking is cancelled" })).toBeVisible();

  await staff.reload();
  await staff.getByLabel("Date", { exact: true }).fill(day);
  const gone = staff.getByRole("region", { name: "Cancelled, expired and no-shows" });
  await gone.getByRole("button", { name: GUEST }).click();
  const detail = staff.getByRole("dialog");
  await expect(detail.getByText("Date, time, guests or table changed")).toBeVisible();
  await expect(detail.getByText("ines.moreau@example.invalid")).toBeVisible();
  await expect(detail.getByText("This site sends no email")).toBeVisible();
  await staff.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await expect(gone.getByRole("button", { name: GUEST })).toBeFocused();
  expect(errors).toEqual([]);
});

test("when the last table goes, the guest is told and joins the waitlist, then accepts an offer", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2] }, { hours: [1080, 1260] });
  await asGuest(page);
  await toReview(page, place.slug, "18:30");
  // Someone else takes the only table between the review and the click.
  const slot = (await times(place.id, day, 2)).times.find((time) => time.label === "18:30")!;
  expect((await book(place.id, slot.startsAt, 2)).status).toBe(200);
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByRole("alert").first()).toContainText("just been taken");
  await page.getByRole("link", { name: "See the times that are free now" }).click();
  await expect(page.getByText("No tables match this date and party size.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^18:30.*full$/ })).toBeDisabled();

  await fillGuest(page);
  await page.getByRole("button", { name: "Join the waitlist" }).click();
  await expect(page.getByRole("heading", { name: "You are on the waitlist" })).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await work(staff, "host", place.slug, "Waitlist");
  // A host recognises the guest without seeing the full address.
  await expect(staff.getByText("i***@example.invalid")).toBeVisible();
  await staff.getByRole("button", { name: "Offer a table" }).click();
  await expect(staff.getByText("No table is free in that time yet.")).toBeVisible();

  await open(staff, "Reservations");
  await staff.getByLabel("Date", { exact: true }).fill(day);
  await staff
    .getByRole("region", { name: "Bookings", exact: true })
    .getByRole("button", { name: "Test Guest" })
    .click();
  await staff.getByRole("button", { name: "Cancel booking" }).click();
  await staff.getByLabel("Reason, optional").fill("Guest rang");
  await staff.getByRole("button", { name: "Yes, cancel and free the table" }).click();
  await expect(staff.getByText("Cancelled: Guest rang")).toBeVisible();
  await staff.getByRole("button", { name: "Close" }).click();
  await open(staff, "Waitlist");
  await staff.getByRole("button", { name: "Offer a table" }).click();
  await staff.getByLabel("Free times").selectOption({ label: "18:30" });
  await staff.getByRole("button", { name: "Make the offer" }).click();
  await expect(staff.getByText(/^Offered 18:30, open until/)).toBeVisible();

  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("heading", { name: "A table is free for you" })).toBeVisible();
  await page.getByRole("button", { name: "Accept 18:30" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  await staff.reload();
  await expect(staff.getByText("Booked", { exact: true })).toBeVisible();
});

test("a lost reply never books twice", async ({ page }) => {
  const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] });
  await asGuest(page);
  await toReview(page, place.slug, "19:00");
  // The server books, but the answer does not arrive.
  await page.route(
    "**/rpc/create_booking",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByText("we do not know if your table is booked")).toBeVisible();
  await page.getByRole("button", { name: "Send it again" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  const { rows } = await db.query(
    "select count(*)::integer as n from app.reservations where location_id = $1",
    [place.id],
  );
  expect(rows[0].n).toBe(1);
});

test("a manager confirms requests, blocks a table and closes a day", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2], T2: [1, 2] });
  await work(page, "manager", place.slug, "Restaurant settings");
  await page.getByLabel(/^Staff confirm each online booking/).check();
  await expect(
    page.getByRole("region", { name: "Confirming online" }).getByText("Saved."),
  ).toBeVisible();

  const guest = await (await browser.newContext()).newPage();
  await asGuest(guest);
  await toReview(guest, place.slug, "19:00");
  await guest.getByRole("button", { name: "Book this table" }).click();
  await expect(
    guest.getByRole("heading", { name: "Your request is with the restaurant" }),
  ).toBeVisible();

  await open(page, "Reservations");
  await page.getByLabel("Date", { exact: true }).fill(day);
  await expect(page.getByText("1 waiting for an answer.")).toBeVisible();
  await page
    .getByRole("region", { name: "Bookings", exact: true })
    .getByRole("button", { name: GUEST })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("Confirmed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Your table is booked" })).toBeVisible();

  // The booked table cannot be blocked, and the free one can.
  await open(page, "Floor");
  await page.getByLabel("Show the floor at").fill(`${day}T19:30`);
  await expect(page.getByText(`Confirmed: ${GUEST}, 2 guests, until 21:00`)).toBeVisible();
  for (const [table, outcome] of [
    ["T1", "A table is booked or blocked in that time."],
    ["T2", "Blocked until 21:30: Chair repair"],
  ] as const) {
    await page.getByRole("button", { name: `Table ${table}` }).click();
    await page.getByLabel("Reason").fill("Chair repair");
    await page.getByRole("button", { name: "Block the table" }).click();
    await expect(page.getByRole("dialog").getByText(outcome)).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
  }
  expect((await times(place.id, day, 2)).times.find((t) => t.label === "19:30")).toMatchObject({
    available: false,
  });
  await page.getByRole("button", { name: "Table T2" }).click();
  await page.getByRole("button", { name: "Lift the block" }).click();
  await expect(page.getByRole("dialog").getByText("Free", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  // Closing a day names the bookings it touches before anything changes.
  await open(page, "Restaurant settings");
  await page.getByLabel("Closed from").fill(`${day}T00:00`);
  await page.getByLabel("Closed until").fill(`${day}T23:30`);
  await page.getByLabel("Reason").fill("Kitchen repair");
  await page.getByRole("button", { name: "Add the closure" }).click();
  await expect(page.getByText(/^1 booking falls in this time/)).toBeVisible();
  expect((await times(place.id, day, 2)).times.length).toBeGreaterThan(0);
  await page.getByLabel("Close anyway").check();
  await page.getByRole("button", { name: "Add the closure" }).click();
  await expect(page.getByRole("button", { name: "Remove Kitchen repair" })).toBeVisible();
  await guest.goto(requestFor(place.slug));
  await expect(guest.getByText("The restaurant is closed on this date.")).toBeVisible();

  await open(page, "Changes");
  await expect(page.getByText("Closed dates added")).toBeVisible();
  await expect(page.getByText("Table blocked")).toBeVisible();
});

test("staff add, move and correct a booking, and arrange the floor", async ({ page }) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { F1: [2, 4], F2: [2, 4], T1: [1, 2] });
  await join(db, place, ["F1", "F2"], 5, 8);
  await work(page, "manager", place.slug, "Reservations");
  await page.getByLabel("Date", { exact: true }).fill(day);
  await page.getByRole("button", { name: "Add a booking" }).click();
  const panel = page.getByRole("dialog");
  await panel.getByLabel("Guests").fill("7");
  await panel.getByLabel("Time").selectOption({ label: "19:00" });
  // Only the joined tables seat seven.
  await expect(panel.getByLabel("Table").getByRole("option")).toHaveText([
    "Smallest free table",
    "F1 and F2, up to 8",
  ]);
  await panel.getByLabel("Guest name").fill("Sample Group");
  await panel.getByRole("button", { name: "Add the booking" }).click();
  await expect(panel.getByText("tables F1 and F2")).toBeVisible();

  await panel.getByRole("button", { name: "Move" }).click();
  await panel.getByLabel("Guests").fill("2");
  await panel.getByLabel("Time").selectOption({ label: "20:00" });
  await panel.getByLabel("Table").selectOption({ label: "T1, up to 2" });
  await panel.getByRole("button", { name: "Save the change" }).click();
  await expect(panel.getByText("Confirmed, table T1.")).toBeVisible();

  await panel.getByRole("button", { name: "Cancel booking" }).click();
  await panel.getByRole("button", { name: "Yes, cancel and free the table" }).click();
  await panel.getByRole("button", { name: "Correct a mistake" }).click();
  await panel.getByRole("button", { name: "Save the correction" }).click();
  await expect(panel.getByText("Give a reason of up to 200 characters.")).toBeVisible();
  await panel.getByLabel("Reason").fill("Wrong guest cancelled");
  await panel.getByRole("button", { name: "Save the correction" }).click();
  await expect(panel.getByText("Corrected to confirmed: Wrong guest cancelled")).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();

  await open(page, "Floor");
  await page.getByText("Arrange the floor").click();
  const add = page.getByRole("region", { name: "Add a table" });
  await add.getByLabel("Table name").fill("b1");
  await add.getByLabel("Most guests").fill("40");
  await add.getByRole("button", { name: "Add the table" }).click();
  await expect(add.getByText("Enter 1 to 30 guests.")).toBeVisible();
  await add.getByLabel("Most guests").fill("3");
  await add.getByRole("button", { name: "Add the table" }).click();
  await page.getByRole("button", { name: "Table B1" }).click();
  await panel.getByLabel("From the left, 0 to 23").fill("12");
  await panel.getByLabel("In use").uncheck();
  await panel.getByRole("button", { name: "Save the table" }).click();
  await expect(panel.getByText("Not in use", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Remove F1 and F2" }).click();
  await expect(page.getByRole("button", { name: "Remove F1 and F2" })).toBeHidden();
  await expect.poll(async () => (await times(place.id, day, 6)).reason).toBe("full");
});

test("inquiries and messages reach the team, and only managers quote", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const place = await newRestaurant(db, { T1: [1, 2] });
  await db.query("update app.locations set city = $1 where id = $2", [place.slug, place.id]);
  await asGuest(page);
  await page.goto("private-dining/");
  await page.getByRole("button", { name: "Send inquiry" }).click();
  await expect(page.getByLabel("Preferred date")).toBeFocused();
  await page.getByLabel("Restaurant", { exact: true }).selectOption({ label: place.slug });
  await page.getByLabel("Preferred date").fill(dayAhead(40));
  await page.getByLabel("Guests").fill("18");
  await page.getByLabel(/^Budget/).fill("1200");
  await fillGuest(page);
  await page.getByRole("button", { name: "Send inquiry" }).click();
  await expect(page.getByText("It is not a booking.")).toBeVisible();
  await page.goto("contact/");
  await page.getByLabel("Restaurant", { exact: true }).selectOption({ label: place.slug });
  await page.getByLabel("Message", { exact: true }).fill("Is there a coat room?\nThank you.");
  await fillGuest(page, "Oskar Lind");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your message is with the restaurant.")).toBeVisible();

  const hostPage = await (await browser.newContext()).newPage();
  await work(hostPage, "host", place.slug, "Inquiries");
  await expect(hostPage.getByText("Managers and owners add the quote.")).toBeVisible();
  await hostPage.getByLabel("Stage").selectOption("contacted");
  await hostPage.getByLabel(/^Note for the team/).fill("Asked about the menu");
  await hostPage.getByRole("button", { name: "Save" }).click();
  await expect(hostPage.getByText("Contacted: Asked about the menu")).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await work(staff, "manager", place.slug, "Inquiries");
  await staff.getByLabel("Stage").selectOption("quoted");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Enter the quoted amount.")).toBeVisible();
  await staff.getByLabel("Quote in euros").fill("1350.50");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText(/quoted €1,350.50/)).toBeVisible();
  const message = staff.getByRole("list", { name: "Messages" }).getByRole("listitem").filter({
    hasText: "coat room",
  });
  await message.getByLabel("Status").selectOption("answered");
  await expect(message.getByLabel("Status")).toHaveValue("answered");
  await expect(message.getByLabel("Status")).toBeEnabled();
  // An inquiry never becomes a booking by itself.
  const { rows } = await db.query(
    "select count(*)::integer as n from app.reservations where location_id = $1",
    [place.id],
  );
  expect(rows[0].n).toBe(0);
});

test("a demo visitor books their own copy, and nobody else can", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await startDemo(page);
  await page.getByRole("link", { name: "Book a table as a guest" }).click();
  await expect(page.getByText("This books in your private demo.")).toBeVisible();
  const address = page.url();
  // London is closed on Mondays and Tuesdays.
  let ahead = 3;
  while ([1, 2].includes(new Date(`${dayAhead(ahead)}T12:00:00Z`).getUTCDay())) ahead += 1;
  await page.getByLabel("Date").fill(dayAhead(ahead));
  await page.getByRole("button", { name: "See times" }).click();
  await page.getByRole("radio", { name: "18:00" }).check();
  await page.getByRole("button", { name: "Continue with 18:00" }).click();
  await fillGuest(page);
  await page.getByRole("button", { name: "Review the booking" }).click();
  await page.getByRole("button", { name: "Book this table" }).click();
  await expect(page.getByRole("heading", { name: "Your table is booked" })).toBeVisible();
  await page.goto("admin/reservations/");
  await page.getByLabel("Date", { exact: true }).fill(dayAhead(ahead));
  await expect(
    page.getByRole("region", { name: "Bookings", exact: true }).getByText(GUEST),
  ).toBeVisible();

  const stranger = await (await browser.newContext()).newPage();
  await startDemo(stranger);
  await stranger.goto(address);
  await expect(stranger.getByText("This demo is not open in this browser")).toBeVisible();
  await stranger.goto("admin/reservations/");
  await stranger.getByLabel("Date", { exact: true }).fill(dayAhead(ahead));
  await expect(stranger.getByText(/^Open 17:30/)).toBeVisible();
  await expect(stranger.getByText(GUEST)).toHaveCount(0);
});

test("an outage never shows times or claims a booking", async ({ page }) => {
  await page.route("**/rest/v1/**", (route) => route.abort());
  await page.goto(requestFor("london", 2, "2027-01-14"));
  // The date may be out of range by the time this runs, so go through the form when it is.
  if (await page.getByRole("button", { name: "See times" }).isVisible()) {
    let ahead = 3;
    while ([1, 2].includes(new Date(`${dayAhead(ahead)}T12:00:00Z`).getUTCDay())) ahead += 1;
    await page.goto(requestFor("london", 2, dayAhead(ahead)));
  }
  await expect(page.getByText("Availability is temporarily unavailable.")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.goto(`manage-booking/#booking=${"A".repeat(43)}`);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/rest/v1/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("This link does not open a booking.")).toBeVisible();
});

test("booking and floor pages fit and pass axe from 320 to 1920px", async ({ page }) => {
  test.setTimeout(150_000);
  const place = await newRestaurant(db, { T1: [1, 2] }, { hours: [1080, 1260] });
  const slot = (await times(place.id, day, 2)).times[0]!;
  const made = await book(place.id, slot.startsAt, 2, { p_name: "Maximiliana Featherstonehaugh" });
  await asGuest(page);
  const guestPages: [string, RegExp][] = [
    [requestFor("london", 2, dayAhead(1)), /Choose a time|Reserve a table/],
    [requestFor(place.slug), /Join the waitlist/],
    [`manage-booking/#booking=${made.body.token}`, /Your table is booked/],
    ["private-dining/", /Send an inquiry/],
    ["contact/", /Send a message/],
  ];
  const sizes = [320, 390, 768, 1024, 1440, 1920];
  for (const [route, heading] of guestPages) {
    await page.goto("policies/");
    await page.goto(route);
    await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    if (/manage/.test(route)) {
      await page.getByRole("button", { name: "Change date, time or guests" }).click();
      await expect(page.getByRole("button", { name: "Choose a new time" })).toBeVisible();
    }
    for (const width of sizes) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
  }
  await startDemo(page);
  for (const section of ["Overview", "Reservations", "Floor", "Waitlist", "Inquiries"]) {
    await open(page, section);
    await expect(page.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
    if (section === "Floor") await page.getByText("Arrange the floor").click();
    if (section === "Reservations") {
      await page.getByRole("button", { name: "Add a booking" }).click();
      await expect(page.getByLabel("Guest name")).toBeVisible();
    }
    for (const width of sizes) {
      await page.setViewportSize({ width, height: 900 });
      await checkPage(page);
    }
    if (section === "Reservations") await page.getByRole("button", { name: "Close" }).click();
  }
});
