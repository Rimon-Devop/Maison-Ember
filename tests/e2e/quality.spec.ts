import { expect, test } from "@playwright/test";
import { ROUTES } from "./routes";

const PUBLIC = ROUTES.filter((route) => !route.startsWith("admin/") || route === "admin/access/");

for (const route of PUBLIC) {
  test(`the keyboard reaches everything and can always be seen: /${route}`, async ({
    page,
    browserName,
  }) => {
    // Safari skips links unless the person turns that on, so this walk says nothing there.
    test.skip(browserName === "webkit", "Tab skips links in WebKit by default");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const expected = await page.evaluate(() => {
      const all = document.querySelectorAll<HTMLElement>(
        "a[href], button, input, select, textarea, summary, [tabindex]",
      );
      const groups = new Set<string>();
      return [...all].filter((node) => {
        if (node.tabIndex < 0 || node.matches(":disabled") || !node.checkVisibility()) return false;
        // One Tab stop for each group of radio buttons.
        if (node instanceof HTMLInputElement && node.type === "radio") {
          if (groups.has(node.name)) return false;
          groups.add(node.name);
        }
        return true;
      }).length;
    });
    const seen: string[] = [];
    for (let step = 0; step < expected + 30; step += 1) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate(() => {
        const node = document.activeElement as HTMLElement | null;
        // The buttons of a film belong to the browser.
        if (!node || node === document.body || node.tagName === "VIDEO") return null;
        node.dataset.stop ??= String(document.querySelectorAll("[data-stop]").length);
        const box = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const label = node.closest("label") ?? node;
        const marked = [style, getComputedStyle(label)].some(
          (one) => one.outlineStyle !== "none" && parseFloat(one.outlineWidth) >= 2,
        );
        return {
          id: node.dataset.stop,
          name: node.outerHTML.slice(0, 90),
          marked,
          inView: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
        };
      });
      // After the last control the browser starts again at the top. A date field has several stops.
      if (!stop || stop.id === seen.at(-1)) continue;
      if (seen.includes(stop.id)) break;
      seen.push(stop.id);
      expect(stop, "has a visible focus mark and is on the screen").toMatchObject({
        name: stop.name,
        marked: true,
        inView: true,
      });
    }
    const missed = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,summary")]
        .filter(
          (node) =>
            node.tabIndex >= 0 &&
            !node.dataset.stop &&
            !node.matches(":disabled, [type=radio]") &&
            node.checkVisibility(),
        )
        .map((node) => node.outerHTML.slice(0, 120)),
    );
    expect({ stops: seen.length, missed }).toEqual({ stops: expected, missed: [] });
  });

  test(`at 200% zoom nothing is cut off: /${route}`, async ({ page }) => {
    // A browser at 200% shows half as many CSS pixels: 1280 by 900 becomes this.
    await page.setViewportSize({ width: 640, height: 450 });
    await page.goto(route);
    const cut = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const clipped = [...document.querySelectorAll<HTMLElement>("h1,h2,h3,p,a,button,label,dd,dt")]
        .filter((node) => {
          const style = getComputedStyle(node);
          return (
            node.checkVisibility() &&
            style.clipPath === "none" &&
            style.overflowX !== "visible" &&
            style.overflowX !== "auto" &&
            (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
          );
        })
        .map((node) => node.outerHTML.slice(0, 90));
      return { wide, clipped };
    });
    expect(cut).toEqual({ wide: 0, clipped: [] });
  });
}

test("private pages ask search engines to stay away", async ({ page }) => {
  for (const route of ["admin/", "admin/pos/", "account/", "manage-booking/", "order/status/"]) {
    await page.goto(route);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
});
