import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Runs against a build connected to the local backend: npm run test:e2e:backend.
export default defineConfig(base, {
  testDir: "tests/e2e-backend",
  // The tests share one database and its captured mailbox.
  workers: 2,
});
