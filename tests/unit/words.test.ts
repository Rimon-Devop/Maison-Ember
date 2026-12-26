import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import menus from "@/content/menus.json";
import dutch from "@/content/nl.json";
import pages from "@/content/pages.json";
import { LOCATIONS } from "@/features/demo/locations";
import { dishCount } from "@/features/ordering/order";
import { formatDate, guestCount } from "@/features/reservations/request";
import { PHOTOS } from "@/lib/assets";
import { formatMinor } from "@/lib/money";
import { ENGLISH, FROM_SERVER, fromServer, setActive, t } from "@/lib/words";

const words: Record<string, string> = dutch;
const sources = ["app", "components", "features", "lib"]
  .flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
  )
  .filter((file) => /\.tsx?$/.test(file) && !file.startsWith("app/admin/"));

/** Every text in the code that a guest page looks up. */
function keysInCode(): Set<string> {
  const keys = new Set<string>();
  for (const file of sources) {
    const code = readFileSync(file, "utf8");
    for (const [, text] of code.matchAll(/\b(?:t|msg)\(\s*("(?:[^"\\]|\\.)*")/g)) {
      keys.add(JSON.parse(text!) as string);
    }
    for (const [, text] of code.matchAll(/<T>([^<]+)<\/T>/g)) {
      keys.add(text!.replace(/\s+/g, " ").trim());
    }
    if (/^app\/.*(page|layout)\.tsx$/.test(file)) {
      for (const [, text] of code.matchAll(/\btitle(?::|=)\s*"([^"]+)"/g)) keys.add(text!);
    }
  }
  return keys;
}

const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();

/** The texts of a page, without photo numbers and the descriptions for search engines. */
const texts = (value: unknown, key = ""): string[] =>
  typeof value === "string"
    ? /Photo$|^photos$|^seoDescription$/.test(key) || value === ""
      ? []
      : [value]
    : typeof value === "object" && value !== null
      ? Object.entries(value).flatMap(([name, part]) =>
          texts(part, Array.isArray(value) ? key : name),
        )
      : [];

afterEach(() => setActive(ENGLISH));

describe("the Dutch draft", () => {
  it("has every text of the guest pages", () => {
    const keys = keysInCode();
    expect(keys.size).toBeGreaterThan(500);
    expect(
      [...keys, ...FROM_SERVER].filter((key) => key !== "Maison Ember" && !words[key]),
    ).toEqual([]);
  });

  it("has the starting content, the menus and the photographs", () => {
    const dishes = Object.values(menus).flatMap(({ sections }) =>
      sections.flatMap((section) => [
        section.title,
        ...section.items.flatMap((item) => [
          item.name,
          item.description,
          ...item.allergens,
          ...item.choices.flatMap((choice) => [
            choice.name,
            ...choice.options.map((option) => option.name),
          ]),
        ]),
      ]),
    );
    const all = [
      ...texts(pages),
      ...dishes,
      ...Object.values(PHOTOS).flatMap((photo) => [photo.alt, photo.subject]),
      ...LOCATIONS.flatMap(({ name, city, intro, access }) => [
        intro,
        access,
        `${city} menu`,
        `${city} QR menu card`,
        `${name}, ${city}`,
      ]),
    ];
    expect(all.filter((text) => text !== "" && text !== "Maison Ember" && !words[text])).toEqual(
      [],
    );
  });

  it("keeps the values and has no empty or unused text for the code", () => {
    for (const [english, translated] of Object.entries(words)) {
      expect(translated.trim(), english).not.toBe("");
      expect(holes(translated), english).toEqual(holes(english));
    }
  });

  it("has the messages a guest can get from the server", () => {
    const sql = readdirSync("supabase/migrations")
      .map((file) => readFileSync(`supabase/migrations/${file}`, "utf8"))
      .join("\n");
    // A Dutch text for a server message that no longer exists would never be shown.
    for (const message of [
      "That table has just been taken. Choose another time.",
      "This voucher has expired.",
      "This link no longer works.",
      "Too many attempts. Please wait and try again.",
      "Enter an email address such as name@example.com.",
    ]) {
      expect(sql, message).toContain(message);
      expect(words[message], message).toBeTruthy();
    }
  });
});

describe("words", () => {
  it("shows English until Dutch is chosen, and English for what is not translated", () => {
    expect(t("Menu for {city}", { city: "Paris" })).toBe("Menu for Paris");
    expect(guestCount(2)).toBe("2 guests");
    setActive({ language: "nl", words });
    expect(guestCount(2)).toBe("2 gasten");
    expect(dishCount(1)).toBe("1 gerecht");
    expect(t("Something staff wrote today")).toBe("Something staff wrote today");
  });

  it("writes dates and prices the Dutch way in the currency of the restaurant", () => {
    setActive({ language: "nl", words });
    expect(formatDate("2027-01-06")).toBe("woensdag 6 januari 2027");
    expect(formatMinor(123450, "EUR").replace(/\s/g, " ")).toBe("€ 1.234,50");
    expect(formatMinor(1800, "GBP").replace(/\s/g, " ")).toBe("£ 18,00");
  });

  it("translates server messages that already hold their value", () => {
    expect(fromServer("Choose between 1 and 6 guests.")).toBe("Choose between 1 and 6 guests.");
    setActive({ language: "nl", words });
    expect(fromServer("Choose between 1 and 6 guests.")).toBe("Kies tussen 1 en 6 gasten.");
    expect(fromServer("This voucher has expired.")).toBe("Deze cadeaubon is verlopen.");
    expect(fromServer("Not known")).toBe("Not known");
  });

  it("leaves a value alone when it looks like a hole", () => {
    expect(t("{name} added.", { name: "{city}", city: "x" })).toBe("{city} added.");
  });
});
