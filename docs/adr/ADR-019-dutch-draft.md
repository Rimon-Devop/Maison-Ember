# ADR-019: The Dutch draft
Status: **accepted under the owner's standing approval, 26 Dec 2026**. Changes parts of [ADR-009](ADR-009-language-cms-seo.md). The translation itself is **not approved**: no Dutch reviewer has read it.

## Decisions
1. **The guest pages can be shown in Dutch.** Every Dutch page says at the top that the translation is a draft. The staff pages are in English.
2. **The English text is the key.** `t("Book this table")` looks the text up in `content/nl.json`. A missing text appears in English instead of as a code.
3. **When staff rewrite a text, the old translation disappears.** The new text appears in English and is marked as English for screen readers. Nobody reads an outdated translation. Staff cannot edit the Dutch texts yet.
4. **No separate web addresses for Dutch.** The choice is kept in the browser, and only guests who choose Dutch download the words. Search engines see English. Separate addresses for a draft would invite people to rely on it.
5. **Dates and numbers follow the language. The currency follows the restaurant.** London stays in pounds.
6. **Messages from the server** are translated in the browser by their English text.
7. **Private links and messages to guests** work the same in both languages.

## Before it can lose the word "draft"
A Dutch speaker reads `content/nl.json` and the texts in the messages migration, above all the policies, allergy notes and payment texts.
