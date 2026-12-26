import AxeBuilder from "@axe-core/playwright";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { expect, test, type Page } from "@playwright/test";
import { ROUTES, TIMES } from "./routes";

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];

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

test("without a backend the times page shows no times and says why", async ({ page }) => {
  await page.goto(TIMES);
  await expect(page.getByText("not connected in this copy of the site")).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Continue/ })).toHaveCount(0);
});

test("a closed day is explained and the form keeps its values", async ({ page }) => {
  await page.goto("reservations/");
  await page.getByLabel("Guests").selectOption("5");
  await page.getByLabel("Date").fill("2027-01-11");
  await page.getByRole("button", { name: "See times" }).click();
  await expect(page.getByText("London is closed on Mondays.")).toBeVisible();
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

test("the old staff address explains that nobody can sign in here", async ({ page }) => {
  await page.goto("admin/");
  await expect(page.getByText("nobody can sign in here")).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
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

test("menu follows the chosen restaurant, its currency and availability", async ({ page }) => {
  await page.goto("menu/");
  const scallops = page.getByRole("listitem").filter({ hasText: "Seared scallops" });
  await expect(scallops).toContainText("£21.00");
  await page.getByRole("link", { name: "Paris", exact: true }).first().click();
  await expect(page.getByText("Atelier Ember, Paris. Prices in euros.")).toBeVisible();
  await expect(scallops).toContainText("Not available");
  await expect(page.getByText("£")).toHaveCount(0);
  await page.getByRole("link", { name: "Amsterdam", exact: true }).first().click();
  await expect(scallops).toContainText("€23.00");
});

test("menus show the right prices without scripts", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}menu/`);
  await expect(page.getByText("£34.00")).toBeVisible();
  await page.goto(`${baseURL}menu/paris/`);
  await expect(page.getByText("€39.00")).toBeVisible();
  await expect(page.getByText("£")).toHaveCount(0);
  await context.close();
});

test("the QR code scans to the right menu", async ({ page, baseURL }) => {
  await page.goto("qr-menu/paris/");
  const image = PNG.sync.read(await page.locator("[data-qr]").screenshot());
  const code = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
  expect(code?.data).toBe(`${baseURL}menu/paris/`);
  await page.goto(code!.data);
  await expect(page.getByText("Atelier Ember, Paris.")).toBeVisible();
});

test("printing keeps the menu or the card and drops the site chrome", async ({ page }) => {
  await page.emulateMedia({ media: "print" });
  await page.goto("qr-menu/");
  await expect(page.locator("[data-qr]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print card" })).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  await page.goto("menu/");
  await expect(page.getByText("Wood-fired sea bass")).toBeVisible();
  await expect(page.getByRole("banner")).toBeHidden();
});

test("gallery filters, opens by keyboard and returns focus", async ({ page }) => {
  await page.goto("gallery/");
  await page.getByRole("button", { name: "Kitchen", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("3 photographs");
  const first = page.getByRole("button", { name: /^Enlarge/ }).first();
  await first.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByText("3 of 3")).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(first).toBeFocused();
});

for (const route of ["private-dining/", "contact/", "order/", "account/"]) {
  test(`/${route} form is switched off and says why`, async ({ page }) => {
    await page.goto(route);
    const form = page.getByRole("form");
    await expect(form.getByRole("button")).toBeDisabled();
    for (const field of await form.locator("input,select,textarea").all()) {
      await expect(field).toBeDisabled();
    }
    await expect(page.getByText(/switched off|not open yet/).first()).toBeVisible();
  });
}

test("the script policy blocks injected inline scripts", async ({ page }) => {
  await page.goto("");
  const ran = await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.injected = true";
    document.head.append(script);
    return "injected" in window;
  });
  expect(ran).toBe(false);
});

test("every page has its own title and description", async ({ page }) => {
  const seen = new Map<string, string>();
  for (const route of ROUTES.filter((r) => !r.includes("?"))) {
    await page.goto(route);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description, route).toBeTruthy();
    const key = `${await page.title()} ${description}`;
    expect(seen.get(key), route).toBeUndefined();
    seen.set(key, route);
  }
});

test("the films, their captions and their pictures are part of the site", async ({
  page,
  request,
}) => {
  await page.goto("demo/");
  const films = await page
    .locator("video")
    .evaluateAll((all) =>
      all.map((film) => [
        (film as HTMLVideoElement).poster,
        film.querySelector("source")!.src,
        film.querySelector("track")!.src,
      ]),
    );
  expect(films).toHaveLength(2);
  for (const address of films.flat()) {
    expect((await request.get(address)).status(), address).toBe(200);
  }
  const captions = await (await request.get(films[0]![2]!)).text();
  expect(captions).toMatch(/^WEBVTT\n/);
});

test("choices made before the scripts have loaded are kept", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js", async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("", { waitUntil: "commit" });
  await page.getByRole("combobox", { name: "Restaurant" }).selectOption("amsterdam");
  await page.getByLabel("Guests").selectOption("4");
  await page.getByLabel("Date").fill("2027-01-15");
  release();
  // React leaves its mark on an element once it has taken it over.
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("form select")!).some((key) => key.startsWith("__react")),
  );
  await expect(page.getByLabel("Guests")).toHaveValue("4");
  await expect(page.getByLabel("Date")).toHaveValue("2027-01-15");
  await expect(page.getByRole("combobox", { name: "Restaurant" })).toHaveValue("amsterdam");
});
