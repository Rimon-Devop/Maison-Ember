// Converts the original photographs into the sizes the site serves and strips their metadata.
// Usage: node scripts/optimize-photos.mjs <folder with A01.png … A18.png>
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { FALLBACK_WIDTH, PHOTO_WIDTHS } from "../lib/photo-sizes.mjs";

const source = process.argv[2];
if (!source) throw new Error("Give the folder that holds the original photographs");
const target = "public/photos";
mkdirSync(target, { recursive: true });

const originals = readdirSync(source).filter((file) => /^A\d{2}\.png$/.test(file));
if (!originals.length) throw new Error(`No photographs named like A01.png in ${source}`);
async function convert(file) {
  const id = file.slice(0, 3);
  for (const width of PHOTO_WIDTHS) {
    // Dark plaster walls show bands in 4:2:0 colour, so keep full colour detail.
    await sharp(join(source, file))
      .resize({ width, withoutEnlargement: true })
      .avif({ quality: 52, effort: 5, chromaSubsampling: "4:4:4" })
      .toFile(join(target, `${id}-${width}.avif`));
  }
  await sharp(join(source, file))
    .resize({ width: FALLBACK_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80, smartSubsample: true })
    .toFile(join(target, `${id}-${FALLBACK_WIDTH}.webp`));
}
const queue = [...originals];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) await convert(file);
  }),
);
const files = readdirSync(target);
const bytes = files.reduce((sum, file) => sum + statSync(join(target, file)).size, 0);
console.log(
  `${originals.length} photographs, ${files.length} files, ${Math.round(bytes / 1024)} KB`,
);
