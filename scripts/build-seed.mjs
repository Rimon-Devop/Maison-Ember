// Writes supabase/seed-content.sql from content/*.json and the photograph list, so the database starts
// with exactly what the site was built with. Run it after changing those files.
import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
const json = (value) => `${quote(JSON.stringify(value))}::jsonb`;
const org = "(select id from app.organizations where slug = 'maison-ember')";

const photos = [
  ...readFileSync("lib/assets.ts", "utf8").matchAll(/^ {2}(A\d\d): \{[\s\S]*?alt: "([^"]+)"/gm),
];
const lines = [
  "-- Written by scripts/build-seed.mjs from content/ and lib/assets.ts. Do not edit it by hand.",
  "insert into app.media_assets (org_id, id, alt, rights_note, status) values",
  photos
    .map(
      ([, id, alt]) =>
        `  (${org}, ${quote(id)}, ${quote(alt)}, 'Computer-generated concept image. Public use is not confirmed yet, so public builds leave the space empty.', 'approved')`,
    )
    .join(",\n") + ";",
];
for (const [page, content] of Object.entries(read("content/pages.json"))) {
  lines.push(
    `select private.install_document(${org}, null, 'page', ${quote(page)}, 'en', ${json(content)});`,
  );
}
for (const [slug, { sections, soldOut }] of Object.entries(read("content/menus.json"))) {
  const location = `(select id from app.locations where slug = ${quote(slug)} and org_id = ${org})`;
  const fresh = structuredClone(sections);
  for (const item of fresh.flatMap((section) => section.items)) {
    item.id = null;
    for (const option of item.choices.flatMap((choice) => choice.options)) option.id = null;
  }
  lines.push(
    `select private.install_document(${org}, ${location}, 'menu', 'menu', 'en', ${json({ sections: fresh })});`,
    `update app.menu_items set sold_out = true where location_id = ${location} and code in (${soldOut.map(quote).join(", ") || "''"});`,
  );
}
writeFileSync("supabase/seed-content.sql", `${lines.join("\n")}\n`);
console.log(`Seed written: ${photos.length} photographs`);
