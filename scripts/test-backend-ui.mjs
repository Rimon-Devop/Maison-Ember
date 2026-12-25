// Builds the site against the local backend, runs the connected browser tests, and checks that no
// privileged key reached the files a browser downloads.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const status = JSON.parse(
  execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const env = {
  ...process.env,
  // The Auth redirect list contains exactly this path.
  NEXT_PUBLIC_BASE_PATH: "/Maison-Ember",
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
};
const run = (...args) => {
  const { status: code } = spawnSync("npm", ["run", ...args], { stdio: "inherit", env });
  if (code) process.exit(code);
};
run("build");

const secrets = [status.SECRET_KEY, status.SERVICE_ROLE_KEY, status.JWT_SECRET];
// The library itself contains the bare prefix, so look for a prefix with a key behind it.
const anyKey = /sb_secret_[A-Za-z0-9_-]{8}|"role":"service_role"/;
if (secrets.some((secret) => !secret)) throw new Error("Could not read the keys to search for");
const files = readdirSync("out", { recursive: true, withFileTypes: true }).filter((f) =>
  f.isFile(),
);
for (const file of files) {
  const text = readFileSync(join(file.parentPath, file.name), "latin1");
  if (anyKey.test(text) || secrets.some((secret) => text.includes(secret))) {
    throw new Error(`A privileged key is in the browser build: ${file.name}`);
  }
}
console.log(`No privileged key in ${files.length} built files`);

run("test:e2e:backend:only");
