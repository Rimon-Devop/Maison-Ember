/**
 * The words of the guest pages. The English text in the code is also the key, so a text without a
 * translation stays readable, and one that staff rewrite never shows an outdated translation.
 * Staff pages are in English only.
 */
export const LANGUAGES = ["en", "nl"] as const;
export type Language = (typeof LANGUAGES)[number];
export interface Active {
  language: Language;
  words: Readonly<Record<string, string>>;
}
type Values = Readonly<Record<string, string | number | null | undefined>>;

export const ENGLISH: Active = { language: "en", words: {} };
let active: Active = ENGLISH;
const listeners = new Set<() => void>();

export const getActive = () => active;
export function setActive(next: Active): void {
  if (next.language === active.language) return;
  active = next;
  for (const listener of listeners) listener();
}
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** False while a text would appear in English on a Dutch page. */
export const isTranslated = (text: string) =>
  active.language === "en" || Object.hasOwn(active.words, text);

/** Translates a text and fills in values, such as t("{n} days ahead", { n: 3 }). */
export function t(text: string, values: Values = {}): string {
  const words = Object.hasOwn(active.words, text) ? active.words[text]! : text;
  return words.replace(/\{(\w+)\}/g, (hole, name: string) =>
    name in values ? String(values[name] ?? "") : hole,
  );
}

/** Messages of the server that hold a value. */
export const FROM_SERVER = [
  "Choose between 1 and {n} guests.",
  "Tables open {n} days ahead. Choose an earlier date.",
  "This voucher works only in {n}.",
];

/** Translates a message that the server wrote, also when it already holds its value. */
export function fromServer(text: string): string {
  if (isTranslated(text)) return t(text);
  for (const pattern of FROM_SERVER) {
    const [before = "", after = ""] = pattern.split("{n}");
    if (text.startsWith(before) && text.endsWith(after)) {
      return t(pattern, { n: text.slice(before.length, text.length - after.length) });
    }
  }
  return text;
}

/** Marks a text that is translated later, where it is shown. */
export const msg = <T extends string>(text: T): T => text;

/** For dates and prices. The currency always comes from the restaurant. */
export const currentLocale = () => (active.language === "nl" ? "nl-NL" : "en-GB");
