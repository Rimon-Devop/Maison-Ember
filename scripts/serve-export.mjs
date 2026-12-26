// Serves out/ locally the way a static host would, under NEXT_PUBLIC_BASE_PATH.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { createGzip } from "node:zlib";

const root = resolve("out");
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const portFlag = process.argv.indexOf("--port");
const port = portFlag > 0 ? Number(process.argv[portFlag + 1]) : 4173;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt; charset=utf-8",
};

if (!existsSync(root)) {
  console.error("out/ is missing. Run npm run build first.");
  process.exit(1);
}

function locate(pathname) {
  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`)) return null;
  const file = resolve(join(root, pathname.slice(basePath.length)));
  if (file !== root && !file.startsWith(root + sep)) return null;
  if (!existsSync(file)) return null;
  if (!statSync(file).isDirectory()) return file;
  const index = join(file, "index.html");
  return existsSync(index) ? index : null;
}

createServer((request, response) => {
  let file = null;
  try {
    file = locate(decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname));
  } catch {
    // Malformed URL: falls through to 404.
  }
  const status = file ? 200 : 404;
  const target = file ?? join(root, "404.html");
  const type = types[extname(target)] ?? "application/octet-stream";
  // Static hosts compress text, so measurements here should count compressed bytes too.
  const small =
    /^text|json|svg/.test(type) && /\bgzip\b/.test(request.headers["accept-encoding"] ?? "");
  response.writeHead(status, {
    "content-type": type,
    "x-content-type-options": "nosniff",
    vary: "accept-encoding",
    ...(small && { "content-encoding": "gzip" }),
  });
  if (small) createReadStream(target).pipe(createGzip()).pipe(response);
  else createReadStream(target).pipe(response);
}).listen(port, "127.0.0.1", () => {
  console.log(`Serving out/ at http://127.0.0.1:${port}${basePath}/`);
});
