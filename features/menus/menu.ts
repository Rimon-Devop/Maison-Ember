import * as z from "zod/mini";
import menus from "@/content/menus.json";
import type { Currency } from "@/lib/money";
import { t } from "@/lib/words";

export const DIETS = ["vegetarian", "vegan", "pescatarian"] as const;
export type Diet = (typeof DIETS)[number];

const Option = z.object({ id: z.nullable(z.string()), name: z.string(), price: z.int() });
const Choice = z.object({
  name: z.string(),
  min: z.int(),
  max: z.int(),
  options: z.array(Option),
});
const Item = z.object({
  id: z.nullable(z.string()),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  /** Minor units, such as pence. Empty only in a draft. */
  price: z.nullable(z.int()),
  diet: z.nullable(z.enum(DIETS)),
  allergens: z.array(z.string()),
  /** False when nobody has checked the allergens. Never treated as safe. */
  allergensVerified: z.boolean(),
  photo: z.nullable(z.string()),
  choices: z.array(Choice),
});
const Section = z.object({
  id: z.string(),
  title: z.string(),
  photo: z.nullable(z.string()),
  items: z.array(Item),
});
/** The stored form of a menu, shared by the public pages, the editor and the database. */
export const MenuContent = z.object({ sections: z.array(Section) });
export type MenuContent = z.infer<typeof MenuContent>;
export type MenuSection = z.infer<typeof Section>;
export type MenuItem = z.infer<typeof Item>;
export type MenuChoice = z.infer<typeof Choice>;

export interface Menu {
  currency: Currency;
  sections: readonly MenuSection[];
  /** Codes of the dishes that have run out. */
  soldOut: readonly string[];
}

/** The menus known when the site was built. */
const BUILT: Record<string, Menu> = Object.fromEntries(
  Object.entries(menus).map(([slug, menu]) => [
    slug,
    {
      ...z.parse(MenuContent, menu),
      currency: z.parse(z.enum(["GBP", "EUR"]), menu.currency),
      soldOut: menu.soldOut,
    },
  ]),
);
export const builtMenu = (slug: string): Menu | null => BUILT[slug] ?? null;

export const allergensOf = (sections: readonly MenuSection[]) =>
  [...new Set(sections.flatMap((s) => s.items.flatMap((d) => d.allergens)))].sort();

/** Diets each choice accepts: a vegan dish also suits vegetarians and pescatarians. */
const ACCEPTS: Record<Diet, readonly Diet[]> = {
  vegan: ["vegan"],
  vegetarian: ["vegan", "vegetarian"],
  pescatarian: ["vegan", "vegetarian", "pescatarian"],
};

export interface MenuFilter {
  diet: Diet | null;
  without: readonly string[];
}

export function filterMenu(menu: readonly MenuSection[], filter: MenuFilter): MenuSection[] {
  const matches = (d: MenuItem) => {
    if (filter.diet && (!d.diet || !ACCEPTS[filter.diet].includes(d.diet))) return false;
    if (filter.without.length === 0) return true;
    return d.allergensVerified && !d.allergens.some((a) => filter.without.includes(a));
  };
  return menu
    .map((section) => ({ ...section, items: section.items.filter(matches) }))
    .filter((section) => section.items.length > 0);
}

export function allergenText(d: MenuItem): string {
  if (!d.allergensVerified) return t("Allergens not verified, ask staff");
  if (d.allergens.length === 0) return t("No listed allergens");
  return t("Contains {allergens}", { allergens: d.allergens.map((name) => t(name)).join(", ") });
}
