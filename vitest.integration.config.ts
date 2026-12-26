import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

/**
 * One group may hold thirty restaurants, and most files add their own. The file that tests adding them
 * runs first, and the rest follow by name, so the result never depends on the order of an earlier run.
 */
class FixedOrder extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const place = (file: TestSpecification) =>
      (file.moduleId.endsWith("/locations.test.ts") ? "0" : "1") + file.moduleId;
    return [...files].sort((a, b) => (place(a) < place(b) ? -1 : 1));
  }
}

// These tests need the real local stack: npm run db:start, then npm run test:db.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    // The files share one database, so they run one after another.
    fileParallelism: false,
    sequence: { sequencer: FixedOrder },
    testTimeout: 20_000,
    hookTimeout: 40_000,
  },
});
