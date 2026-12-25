// Copies the published website text and menus into content/, so the next build starts with them.
// Search titles and the copy shown during an outage only change this way. Needs the public address
// and publishable key of the backend, and reads nothing that guests cannot read.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (!url || !key) throw new Error("Set the two NEXT_PUBLIC_SUPABASE values first");

const response = await fetch(`${url}/rest/v1/public_documents?locale=eq.en&order=kind,key`, {
  headers: { apikey: key },
});
if (!response.ok) throw new Error(`The backend answered ${response.status}`);
const documents = await response.json();

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const pages = read("content/pages.json");
const menus = read("content/menus.json");
for (const row of documents) {
  // Only pages and restaurants this build knows. Newer restaurants load their menu when opened.
  if (row.kind === "page" && row.key in pages) {
    // Keeps the order of the fields, so a change shows as a small difference.
    pages[row.key] = Object.fromEntries(
      Object.keys(pages[row.key]).map((field) => {
        const value = row.content[field];
        const pairs = Array.isArray(value) && typeof value[0] === "object";
        return [field, pairs ? value.map(({ title, text }) => ({ title, text })) : value];
      }),
    );
  } else if (row.kind === "menu" && row.location_slug in menus) {
    const items = row.content.sections.flatMap((section) => section.items);
    menus[row.location_slug] = {
      currency: row.currency,
      soldOut: items.filter((item) => row.sold_out.includes(item.id)).map((item) => item.code),
      sections: row.content.sections.map(({ id, title, photo, items: list }) => ({
        id,
        title,
        photo,
        items: list.map((item) => ({
          id: null,
          code: item.code,
          name: item.name,
          description: item.description,
          price: item.price,
          diet: item.diet,
          allergens: item.allergens,
          allergensVerified: item.allergensVerified,
          photo: item.photo,
          choices: item.choices.map((choice) => ({
            name: choice.name,
            min: choice.min,
            max: choice.max,
            options: choice.options.map((option) => ({
              id: null,
              name: option.name,
              price: option.price,
            })),
          })),
        })),
      })),
    };
  }
}
const uploads = JSON.stringify([pages, menus]).match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g);
writeFileSync("content/pages.json", `${JSON.stringify(pages, null, 2)}\n`);
writeFileSync("content/menus.json", `${JSON.stringify(menus, null, 2)}\n`);
console.log(`Pulled ${documents.length} documents. Run prettier on content/, then build.`);
if (uploads)
  console.log(`${uploads.length} places use an uploaded photograph, loaded when opened.`);
