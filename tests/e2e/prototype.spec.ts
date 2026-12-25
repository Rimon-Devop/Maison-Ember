import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const TIMES = "reservations/?location=paris&guests=3&date=2027-01-14";
const ROUTES = ["", "menu/", "reservations/", TIMES, "admin/"];

// A Wednesday, so date rules give the same answer whenever the suite runs.
async function freezeTime(page: Page) {
  await page.clock.setFixedTime(new Date("2027-01-06T12:00:00Z"));
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => {
    // Next cancels link prefetches when a page closes or navigates.
    if (request.failure()?.errorText !== "net::ERR_ABORTED") errors.push(request.url());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  return errors;
}

test.beforeEach(async ({ page }) => freezeTime(page));

for (const route of ROUTES) {
  test.describe(`/${route}`, () => {
    for (const width of WIDTHS) {
      test(`fits ${width}px without errors`, async ({ page }) => {
        const errors = collectErrors(page);
        // Measure the settled layout, not a frame of the opening animation.
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const report = await page.evaluate(() => {
          const limit = document.documentElement.clientWidth;
          const clipped = [...document.querySelectorAll("h1,h2,h3,p,a,button,label,select,input")]
            .filter((el) => {
              const box = el.getBoundingClientRect();
              const hidden = el.closest(".sr-only") || box.width <= 1;
              return !hidden && (box.right > limit + 1 || box.left < -1);
            })
            .map((el) => `${el.tagName} ${el.textContent?.slice(0, 40)}`);
          return { overflow: document.documentElement.scrollWidth - limit, clipped };
        });
        expect(report).toEqual({ overflow: 0, clipped: [] });
        expect(errors).toEqual([]);
      });
    }

    for (const width of [390, 1440]) {
      test(`passes axe WCAG A and AA rules at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => [v.id, v.nodes.map((n) => n.html)])).toEqual([]);
      });
    }
  });
}

test("home booking controls carry the request to the times page", async ({ page }) => {
  await page.goto("");
  await page.getByRole("combobox", { name: "Restaurant" }).selectOption("amsterdam");
  await page.getByLabel("Guests").selectOption("4");
  await page.getByLabel("Date").fill("2027-01-15");
  await page.getByRole("button", { name: "Find a table" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Choose a time" })).toBeVisible();
  await expect(page.getByText("Amsterdam, 4 guests, Friday 15 January 2027.")).toBeVisible();
});

test("times page explains it is a sample and cannot book", async ({ page }) => {
  await page.goto(TIMES);
  await expect(page.getByText("not live availability")).toBeVisible();
  await expect(page.getByRole("radio", { name: /18:30.*full/ })).toBeDisabled();
  await page.getByRole("radio", { name: "19:00" }).check();
  await expect(page.getByRole("button", { name: "Continue with 19:00" })).toBeDisabled();
  await expect(page.getByText("Nothing has been reserved.")).toBeVisible();
});

test("a closed day is explained and the form keeps its values", async ({ page }) => {
  await page.goto("reservations/");
  await page.getByLabel("Guests").selectOption("5");
  await page.getByLabel("Date").fill("2027-01-11");
  await page.getByRole("button", { name: "See times" }).click();
  await expect(page.getByText("London is closed on Mondays and Tuesdays.")).toBeVisible();
  await expect(page.getByLabel("Date")).toBeFocused();
  await expect(page.getByLabel("Guests")).toHaveValue("5");
});

test("Change and browser Back keep the request", async ({ page }) => {
  await page.goto(TIMES);
  await page.getByRole("link", { name: "Change" }).click();
  await expect(page.getByRole("combobox", { name: "Restaurant" })).toHaveValue("paris");
  await expect(page.getByLabel("Guests")).toHaveValue("3");
  await expect(page.getByLabel("Date")).toHaveValue("2027-01-14");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Choose a time" })).toBeVisible();
});

test("tampered links fall back to the form", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("reservations/?location=%3Cscript%3E&guests=99&date=2020-01-01");
  await expect(page.getByRole("heading", { level: 1, name: "Reserve a table" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Restaurant" })).toHaveValue("london");
  expect(errors).toEqual([]);
});

test("menu filters, empty result and clear", async ({ page }) => {
  await page.goto("menu/");
  await expect(page.getByRole("status")).toHaveText("19 items on the menu");
  await page.getByText("Show filters").click();
  await page.getByRole("radio", { name: "Vegan" }).check();
  await expect(page.getByRole("status")).toHaveText("6 items match your filters");
  await page.getByRole("checkbox", { name: "nuts" }).check();
  await page.getByRole("checkbox", { name: "sesame" }).check();
  await expect(page.getByText("No dishes match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("status")).toHaveText("19 items on the menu");
});

test("mobile navigation works by keyboard and closes with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const link = page.getByRole("navigation").getByRole("link", { name: "Menu", exact: true });
  await expect(link).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(link).toBeHidden();
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeFocused();
});

for (const width of [320, 390, 768, 1024]) {
  test(`home booking values are not cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("");
    const tight = await page.locator(".pass-field").evaluateAll((fields) =>
      fields
        .map((field) => {
          const style = getComputedStyle(field);
          const pen = document.createElement("canvas").getContext("2d")!;
          pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const text =
            field instanceof HTMLSelectElement ? field.selectedOptions[0]!.text : "mm/dd/yyyy";
          // 32px covers the arrow or calendar icon.
          return { text, room: field.clientWidth - pen.measureText(text).width - 32 };
        })
        .filter((field) => field.room < 0),
    );
    expect(tight).toEqual([]);
  });
}

test("open navigation and open filters pass axe", async ({ page }) => {
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("menu/");
  await page.getByText("Show filters").click();
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Open navigation" }).click();
  expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([]);
});

test("city picker changes the photograph and booking link", async ({ page }) => {
  await page.goto("");
  await page.getByRole("button", { name: "Paris" }).click();
  await expect(page.getByRole("button", { name: "Paris" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Reserve in Paris" }).click();
  await expect(page.getByRole("combobox", { name: "Restaurant" })).toHaveValue("paris");
});

test("staff overview switches views and disables unfinished actions", async ({ page }) => {
  await page.goto("admin/");
  await expect(page.getByText("Design prototype with invented data.")).toBeVisible();
  await page.getByRole("button", { name: "list" }).click();
  await expect(page.getByText("Free tonight").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add reservation" })).toBeDisabled();
});

test("reduced motion removes the opening animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("internal links and anchors resolve", async ({ page, request }) => {
  for (const route of ROUTES) {
    await page.goto(route);
    const links = await page
      .locator("a[href]")
      .evaluateAll((nodes) => nodes.map((node) => (node as HTMLAnchorElement).href));
    for (const href of new Set(links)) {
      const response = await request.get(href);
      expect(response.status(), href).toBe(200);
      const hash = new URL(href).hash.slice(1);
      if (hash) expect(await response.text(), href).toContain(`id="${hash}"`);
    }
  }
});

test("unknown address shows the not-found page", async ({ page }) => {
  const response = await page.goto("nothing-here/");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
});
