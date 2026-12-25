import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// These tests need the real local stack: npm run db:start, then npm run test:db.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    // The files share one database, so they run one after another.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 40_000,
  },
});
