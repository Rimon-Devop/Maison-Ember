import pages from "@/content/pages.json";

/**
 * What each website page may hold. The database keeps the same list in private.page_fields, and
 * tests/integration/content.test.ts compares the two.
 */
export type FieldKind = "line" | "text" | "photo" | "photos" | "points" | "pairs";
export interface FieldRule {
  label: string;
  kind: FieldKind;
  optional?: true;
  help?: string;
}
export interface Pair {
  title: string;
  text: string;
}
/** The content the site was built with. Its shape is also the type of every page. */
export const BUILT_PAGES = pages;
export type PageKey = keyof typeof pages;
export type PageContent<K extends PageKey = PageKey> = (typeof pages)[K];
export type FieldValue = string | string[] | Pair[];

export const FIELD_LIMITS = { line: 160, text: 800, point: 400, entries: 12, photos: 40 };

const line = (label: string, help?: string): FieldRule => ({ label, kind: "line", help });
const text = (label: string): FieldRule => ({ label, kind: "text" });
const photo = (label: string): FieldRule => ({ label, kind: "photo" });
const SEARCH = {
  seoTitle: line("Title in search results", "Changes when the site is next built, not at once."),
  seoDescription: line(
    "Description in search results",
    "Changes when the site is next built, not at once.",
  ),
};

export const PAGES: {
  [K in PageKey]: { name: string; path: string; fields: Record<keyof PageContent<K>, FieldRule> };
} = {
  home: {
    name: "Home",
    path: "/",
    fields: {
      heroTitle: line("Main heading"),
      heroText: text("Text under the main heading"),
      heroPhoto: photo("Main photograph"),
      storyTitle: line("Story heading"),
      storyText: text("Story"),
      storyPhoto: photo("Story photograph"),
      dish1Name: line("First dish"),
      dish1Text: line("First dish, details"),
      dish1Photo: photo("First dish, photograph"),
      dish2Name: line("Second dish"),
      dish2Text: line("Second dish, details"),
      dish2Photo: photo("Second dish, photograph"),
      dish3Name: line("Third dish"),
      dish3Text: line("Third dish, details"),
      dish3Photo: photo("Third dish, photograph"),
      restaurantsTitle: line("Line above the restaurants"),
      privateTitle: line("Private dining heading"),
      privateText: text("Private dining text"),
      privatePhoto: photo("Private dining photograph"),
      ...SEARCH,
    },
  },
  experience: {
    name: "Dining experience",
    path: "/experience/",
    fields: {
      title: line("Heading"),
      intro: text("Introduction"),
      headerPhoto: photo("Top photograph"),
      fireTitle: line("Cooking heading"),
      fireText: text("Cooking text"),
      producePhoto: photo("Cooking, left photograph"),
      firePhoto: photo("Cooking, right photograph"),
      roomTitle: line("Room heading"),
      roomText: text("Room text"),
      roomPhoto: photo("Room photograph"),
      tastingTitle: line("Tasting menu heading"),
      tastingText: text("Tasting menu text"),
      tastingPhoto: photo("Tasting menu photograph"),
      ...SEARCH,
    },
  },
  gallery: {
    name: "Gallery",
    path: "/gallery/",
    fields: {
      title: line("Heading"),
      intro: text("Introduction"),
      photos: { label: "Photographs, in order", kind: "photos" },
      ...SEARCH,
    },
  },
  "private-dining": {
    name: "Private dining",
    path: "/private-dining/",
    fields: {
      title: line("Heading"),
      intro: text("Introduction"),
      headerPhoto: photo("Top photograph"),
      formatsTitle: line("Heading above the types of evening"),
      formats: { label: "Types of evening", kind: "pairs" },
      processTitle: line("Heading above how it works"),
      processText: text("How it works"),
      ...SEARCH,
    },
  },
  contact: {
    name: "Contact and questions",
    path: "/contact/",
    fields: {
      title: line("Heading"),
      intro: text("Introduction"),
      questions: { label: "Questions and answers", kind: "pairs" },
      ...SEARCH,
    },
  },
  policies: {
    name: "Policies",
    path: "/policies/",
    fields: {
      title: line("Heading"),
      intro: text("Introduction"),
      booking: { label: "Booking", kind: "points" },
      cancellation: { label: "Changes and cancellation", kind: "points" },
      fiction: { label: "Fictional content", kind: "points" },
      accessibility: { label: "Accessibility", kind: "points" },
      ...SEARCH,
    },
  },
  site: {
    name: "Every page",
    path: "/",
    fields: {
      announcement: {
        label: "Announcement",
        kind: "line",
        optional: true,
        help: "Shown at the top of every page. Leave it empty for none.",
      },
      footer: text("Text at the foot of every page"),
    },
  },
};

export const PAGE_KEYS = Object.keys(PAGES) as PageKey[];
