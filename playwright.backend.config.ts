import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Runs against a build connected to the local backend: npm run test:e2e:backend.
export default defineConfig(base, {
  testDir: "tests/e2e-backend",
  // The tests share one database and its captured mailbox.
  workers: 2,
  // A missing control fails its step at once instead of using up the whole test.
  use: { ...base.use, actionTimeout: 10_000 },
  // One group may hold thirty restaurants, and most files add their own. Adding them is tested first.
  projects: process.env.OTHER_BROWSERS
    ? base.projects?.map((project) => ({ ...project, testMatch: "story.spec.ts" }))
    : [
        { ...base.projects?.[0], name: "restaurants", testMatch: "restaurants.spec.ts" },
        {
          ...base.projects?.[0],
          name: "chromium",
          testIgnore: "restaurants.spec.ts",
          dependencies: ["restaurants"],
        },
      ],
});
