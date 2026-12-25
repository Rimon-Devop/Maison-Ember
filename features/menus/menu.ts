import type { PhotoId } from "@/lib/assets";

export type Diet = "vegan" | "vegetarian" | "pescatarian";

export interface Dish {
  code: string;
  name: string;
  description: string;
  priceMinor: number;
  diet?: Diet;
  allergens: readonly string[];
  /** False when the seed says allergens still need checking. Never treated as safe. */
  allergensVerified: boolean;
  available: boolean;
}

export interface MenuSection {
  id: string;
  title: string;
  photo?: PhotoId;
  dishes: readonly Dish[];
}

type Options = { diet?: Diet; unverified?: true; unavailable?: true };

function dish(
  code: string,
  name: string,
  description: string,
  priceMinor: number,
  allergens: readonly string[],
  options: Options = {},
): Dish {
  return {
    code,
    name,
    description,
    priceMinor,
    allergens,
    diet: options.diet,
    allergensVerified: !options.unverified,
    available: !options.unavailable,
  };
}

/** London sample menu from docs/03. Fictional prices and allergen data for design review. */
export const LONDON_MENU: readonly MenuSection[] = [
  {
    id: "to-begin",
    title: "To begin",
    photo: "A08",
    dishes: [
      dish(
        "S01",
        "Ember-roasted beetroot",
        "Goat cheese, walnut, garden herbs",
        1600,
        ["milk", "nuts"],
        { diet: "vegetarian" },
      ),
      dish("S02", "Hearth bread", "Cultured butter, smoked sea salt", 800, ["wheat", "milk"], {
        diet: "vegetarian",
      }),
      dish(
        "S03",
        "Seared scallops",
        "Cauliflower, browned butter, chive",
        2100,
        ["molluscs", "milk"],
        { diet: "pescatarian" },
      ),
      dish("S04", "Charred leeks", "Hazelnut, preserved lemon, herb oil", 1400, ["nuts"], {
        diet: "vegan",
        unavailable: true,
      }),
    ],
  },
  {
    id: "from-the-fire",
    title: "From the fire",
    photo: "A09",
    dishes: [
      dish("F01", "Wood-fired sea bass", "Seasonal greens, preserved lemon", 3400, ["fish"], {
        diet: "pescatarian",
      }),
      dish("F02", "Dry-aged beef ribeye", "Mushroom jus, ember potato", 4800, ["celery", "milk"]),
      dish("F03", "Fire-roasted chicken", "Thyme, roasted garlic, pan jus", 2900, ["celery"]),
      dish("F04", "Charred aubergine", "Tahini, chickpeas, pomegranate", 2300, ["sesame"], {
        diet: "vegan",
      }),
      dish(
        "F05",
        "Wild mushroom risotto",
        "Aged cheese, mushroom stock",
        2600,
        ["milk", "celery"],
        { diet: "vegetarian" },
      ),
    ],
  },
  {
    id: "sides",
    title: "Sides",
    dishes: [
      dish("V01", "Ember potatoes", "Rosemary, sea salt", 850, [], {
        diet: "vegan",
        unverified: true,
      }),
      dish("V02", "Charred greens", "Lemon, toasted almonds", 900, ["nuts"], { diet: "vegan" }),
      dish("V03", "Roast carrots", "Thyme, yoghurt, dukkah", 1000, ["milk", "sesame", "nuts"], {
        diet: "vegetarian",
      }),
    ],
  },
  {
    id: "sweet",
    title: "Sweet",
    photo: "A12",
    dishes: [
      dish(
        "D01",
        "Dark chocolate crémeux",
        "Smoked caramel, hazelnut",
        1400,
        ["milk", "egg", "nuts"],
        { diet: "vegetarian" },
      ),
      dish("D02", "Roasted pear", "Vanilla, almond crumble", 1200, ["wheat", "milk", "nuts"], {
        diet: "vegetarian",
      }),
      dish("D03", "Seasonal sorbet", "Orchard fruit", 850, [], { diet: "vegan", unverified: true }),
    ],
  },
  {
    id: "tasting",
    title: "Tasting",
    dishes: [
      dish("T01", "The Hearth Experience", "Five seasonal courses, advance booking", 8500, [], {
        unverified: true,
      }),
    ],
  },
  {
    id: "drinks",
    title: "Drinks",
    dishes: [
      dish(
        "B01",
        "House botanical spritz",
        "Citrus, rosemary, sparkling water. No alcohol",
        800,
        [],
        { unverified: true },
      ),
      dish("B02", "Seasonal pressed juice", "Apple and ginger. No alcohol", 650, [], {
        unverified: true,
      }),
      dish("B03", "Filter coffee", "Single-origin roast", 450, [], {
        diet: "vegan",
        unverified: true,
      }),
    ],
  },
];

export const ALLERGENS = [
  ...new Set(LONDON_MENU.flatMap((s) => s.dishes.flatMap((d) => d.allergens))),
].sort();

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
  const matches = (d: Dish) => {
    if (filter.diet && (!d.diet || !ACCEPTS[filter.diet].includes(d.diet))) return false;
    if (filter.without.length === 0) return true;
    return d.allergensVerified && !d.allergens.some((a) => filter.without.includes(a));
  };
  return menu
    .map((section) => ({ ...section, dishes: section.dishes.filter(matches) }))
    .filter((section) => section.dishes.length > 0);
}

export function allergenText(d: Dish): string {
  if (!d.allergensVerified) return "Allergens not verified, ask staff";
  return `Contains ${d.allergens.join(", ")}`;
}
