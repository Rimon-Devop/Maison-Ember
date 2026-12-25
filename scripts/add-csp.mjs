// Adds a Content Security Policy to every exported page. Next writes inline scripts, and a static
// page cannot use per-request nonces, so each page lists the exact hashes of its own scripts.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pages = readdirSync("out", { recursive: true }).filter((file) => file.endsWith(".html"));
for (const page of pages) {
  const path = join("out", page);
  const html = readFileSync(path, "utf8");
  const hashes = new Set();
  for (const [, attributes, code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attributes) || !code) continue;
    hashes.add(`'sha256-${createHash("sha256").update(code).digest("base64")}'`);
  }
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(" ")}`,
    // React sets a few style attributes, such as positions on the staff timeline.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
  const charset = html.match(/<meta charSet="utf-8"\s*\/>/i);
  if (!charset) throw new Error(`${page}: charset tag not found, policy not added`);
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}"/>`;
  writeFileSync(
    path,
    html.replace(charset[0], () => charset[0] + tag),
  );
}
console.log(`Added a script policy to ${pages.length} pages`);
