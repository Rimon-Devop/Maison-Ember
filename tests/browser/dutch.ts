import { expect, type Page } from "@playwright/test";
import dutch from "../../content/nl.json" with { type: "json" };

/** English texts of the site that would be a mistake on a Dutch page, also inside a longer line. */
const ENGLISH = Object.entries(dutch)
  .filter(
    ([english, translated]) =>
      english.length > 4 &&
      !english.includes("{") &&
      !translated.toLowerCase().includes(english.toLowerCase()) &&
      // Also Dutch words, or part of a restaurant name.
      !/^(start|begin|order)$/i.test(english),
  )
  .map(([english]) => english);

export async function expectNoEnglish(page: Page) {
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const isLetter = (letter: string | undefined) => letter !== undefined && /[\p{L}]/u.test(letter);
  const left = ENGLISH.filter((english) => {
    const at = text.indexOf(english);
    return at >= 0 && !isLetter(text[at - 1]) && !isLetter(text[at + english.length]);
  });
  expect(left).toEqual([]);
}
