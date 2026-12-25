import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Runs against a build connected to the local backend: npm run test:e2e:backend.
export default defineConfig(base, {
  testDir: "tests/e2e-backend",
  // The tests share one database and its captured mailbox.
  workers: 2,
  // A missing control fails its step at once instead of using up the whole test.
  use: { ...base.use, actionTimeout: 10_000 },
});
