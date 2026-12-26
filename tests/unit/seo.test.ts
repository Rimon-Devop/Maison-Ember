import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
async function builtFor(origin: string) {
  vi.stubEnv("NEXT_PUBLIC_SITE_ORIGIN", origin);
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/Maison-Ember");
  const { findable } = await import("@/lib/seo");
  const { default: sitemap } = await import("@/app/sitemap");
  return { page: findable("/menu/", { title: "Menu" }), sitemap: sitemap() };
}

test("a build without a public address asks no search engine to visit", async () => {
  expect(await builtFor("")).toEqual({ page: { title: "Menu" }, sitemap: [] });
});

test("a published build names each public page once and no private one", async () => {
  const { page, sitemap } = await builtFor("https://example.com");
  expect(page).toEqual({
    title: "Menu",
    robots: { index: true, follow: true },
    alternates: { canonical: "https://example.com/Maison-Ember/menu/" },
  });
  const addresses = sitemap.map(({ url }) => url);
  expect(addresses).toContain("https://example.com/Maison-Ember/location/paris/");
  expect(new Set(addresses).size).toBe(addresses.length);
  expect(addresses.join()).not.toMatch(/admin|account|auth|manage|status/);
});

test("an address with a path or without https is refused", async () => {
  await expect(builtFor("http://example.com")).rejects.toThrow("NEXT_PUBLIC_SITE_ORIGIN");
  vi.resetModules();
  await expect(builtFor("https://example.com/shop")).rejects.toThrow("NEXT_PUBLIC_SITE_ORIGIN");
});
