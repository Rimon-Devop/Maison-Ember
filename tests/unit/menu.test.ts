import { describe, expect, it } from "vitest";
import { allergenText, builtMenu, filterMenu } from "@/features/menus/menu";
import { formatMinor } from "@/lib/money";

function menuFor(slug: string) {
  const menu = builtMenu(slug);
  if (!menu) throw new Error(`No menu for ${slug}`);
  return menu;
}
const LONDON_MENU = menuFor("london").sections;

const codes = (filter: Parameters<typeof filterMenu>[1]) =>
  filterMenu(LONDON_MENU, filter).flatMap((s) => s.items.map((d) => d.code));

describe("menu filters", () => {
  it("shows the whole menu without filters", () => {
    expect(codes({ diet: null, without: [] })).toHaveLength(19);
  });

  it("includes vegan dishes for vegetarians, but not the reverse", () => {
    expect(codes({ diet: "vegetarian", without: [] })).toEqual(
      expect.arrayContaining(["S01", "F04"]),
    );
    expect(codes({ diet: "vegan", without: [] })).toEqual([
      "S04",
      "F04",
      "V01",
      "V02",
      "D03",
      "B03",
    ]);
  });

  it("never offers dishes with no stated diet to someone filtering by diet", () => {
    expect(codes({ diet: "pescatarian", without: [] })).not.toContain("F02");
    expect(codes({ diet: "pescatarian", without: [] })).not.toContain("T01");
  });

  it("removes dishes containing a chosen allergen", () => {
    const remaining = codes({ diet: null, without: ["milk"] });
    expect(remaining).not.toContain("S01");
    expect(remaining).toContain("F01");
  });

  it("treats unverified allergens as unsafe", () => {
    const remaining = codes({ diet: null, without: ["fish"] });
    for (const code of ["V01", "D03", "T01", "B01", "B02", "B03"]) {
      expect(remaining).not.toContain(code);
    }
  });

  it("drops sections left empty", () => {
    const sections = filterMenu(LONDON_MENU, { diet: null, without: ["fish"] });
    expect(sections.map((s) => s.id)).not.toContain("drinks");
  });

  it("says so when allergens are unverified", () => {
    const dishes = LONDON_MENU.flatMap((s) => s.items);
    for (const dish of dishes.filter((d) => d.allergens.length === 0)) {
      expect(dish.allergensVerified).toBe(false);
      expect(allergenText(dish)).toMatch(/not verified/);
    }
  });
});

describe("formatMinor", () => {
  it("formats pounds and euros from minor units", () => {
    expect(formatMinor(850, "GBP")).toBe("£8.50");
    expect(formatMinor(1800, "EUR")).toBe("€18.00");
  });

  it("rejects fractional minor units", () => {
    expect(() => formatMinor(10.5, "GBP")).toThrow(RangeError);
  });
});

describe("menu per restaurant", () => {
  it("prices every dish in the local currency", () => {
    for (const slug of ["paris", "amsterdam"]) {
      const menu = menuFor(slug);
      expect(menu.currency).toBe("EUR");
      expect(menu.sections.flatMap((s) => s.items)).toHaveLength(19);
    }
    expect(menuFor("london").currency).toBe("GBP");
  });

  it("keeps availability separate", () => {
    const missing = (slug: string) => menuFor(slug).soldOut;
    expect([missing("london"), missing("paris"), missing("amsterdam")]).toEqual([
      ["S04"],
      ["S03"],
      ["F02"],
    ]);
  });
});
