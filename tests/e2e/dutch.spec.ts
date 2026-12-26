import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expectNoEnglish } from "../browser/dutch";

const ROUTES = [
  "",
  "menu/",
  "menu/paris/",
  "menu/restaurant/?slug=unknown",
  "experience/",
  "gallery/",
  "locations/",
  "location/amsterdam/",
  "location/?slug=unknown",
  "private-dining/",
  "contact/",
  "policies/",
  "qr-menu/paris/",
  "order/",
  "order/status/",
  "account/",
  "account/register/",
  "account/reset/",
  "auth/callback/",
  "auth/invite/",
  "manage-booking/",
  "reservations/",
  "reservations/?location=paris&guests=3&date=2027-01-14",
  "does-not-exist/",
];
// Names, units and words that are the same in both languages.
const SAME =
  /^(Maison Ember|Ember House|Atelier Ember|Canal Ember|Amsterdam|Restaurants?|Privacy|Menu|Details|English|Nederlands|Sikder Creative Agency|[\d\s£€.,:/-]*|https?:\S+|\d+ minutes?)$/;

async function speakDutch(page: Page) {
  await page.addInitScript(() => localStorage.setItem("maison-ember-language", "nl"));
}

/** Every text a guest can see or hear on the page. */
const wordsOn = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent && !parent.closest("script, style, noscript, next-route-announcer")) {
        found.add(walker.currentNode.textContent!.replace(/\s+/g, " ").trim());
      }
    }
    for (const element of document.body.querySelectorAll("[aria-label], [alt], [placeholder]")) {
      for (const name of ["aria-label", "alt", "placeholder"]) {
        found.add((element.getAttribute(name) ?? "").trim());
      }
    }
    return [...found];
  });

test.beforeEach(({ page }) => page.clock.setFixedTime(new Date("2027-01-06T12:00:00Z")));

for (const route of ROUTES) {
  test(`/${route} is in Dutch, fits and is accessible`, async ({ page, browser }) => {
    const english = await browser.newPage();
    await english.clock.setFixedTime(new Date("2027-01-06T12:00:00Z"));
    await english.goto(route);
    await expect(english.locator("html")).toHaveAttribute("lang", "en");
    await english.waitForLoadState("networkidle");
    const before = new Set(await wordsOn(english));
    const title = await english.title();
    await english.close();

    await speakDutch(page);
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute("lang", "nl");
    await expect(page.getByText("Conceptvertaling, nog niet nagekeken.")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const left = (await wordsOn(page)).filter((text) => before.has(text) && !SAME.test(text));
    expect(left).toEqual([]);
    await expectNoEnglish(page);
    if (!/^(Maison Ember|Menu|Restaurant|Canal Ember, Amsterdam)( \||$)|404/.test(title)) {
      await expect.poll(() => page.title()).not.toBe(title);
    }

    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wide, `overflow at ${width}`).toBeLessThanOrEqual(0);
    }
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes[0]?.html])).toEqual([]);
  });
}

test("a guest switches to Dutch and back, and the choice stays", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("policies/");
  await expect(page).toHaveTitle("Policies | Maison Ember");
  await page.getByRole("button", { name: "Nederlands" }).click();
  await expect(page).toHaveTitle("Voorwaarden | Maison Ember");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Voorwaarden");
  await page.getByRole("banner").getByRole("link", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Van het vuur", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Van het vuur", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "From the fire" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Menu | Maison Ember");
});

test("the language can be changed by keyboard in the menu of a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("");
  await page.getByRole("button", { name: "Open navigation" }).press("Enter");
  await page.getByRole("button", { name: "Nederlands" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Waar vuur en finesse elkaar vinden.",
  );
});

test("the staff area stays in English", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: "Nederlands" }).click();
  await page.getByRole("link", { name: "Voor personeel" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Staff access");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Waar vuur en finesse elkaar vinden.",
  );
});

test("if the Dutch words cannot be loaded, the page stays in English", async ({ page }) => {
  await page.goto("contact/");
  await page.waitForLoadState("networkidle");
  await page.route("**/_next/static/chunks/**", (route) => route.abort());
  await page.getByRole("button", { name: "Nederlands" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dutch could not be loaded" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
