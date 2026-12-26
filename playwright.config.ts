import { defineConfig, devices } from "@playwright/test";

// Tests run against the real static export, served under the same base path it was built with.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const port = 4173;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${port}${basePath}/` },
  projects: process.env.OTHER_BROWSERS
    ? [
        { name: "firefox", use: { ...devices["Desktop Firefox"] } },
        { name: "webkit", use: { ...devices["Desktop Safari"] } },
      ]
    : [
        {
          name: "chromium",
          use: {
            ...devices["Desktop Chrome"],
            // Set CHROMIUM_PATH to use a browser that is already installed.
            launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
          },
        },
      ],
  webServer: {
    command: `node scripts/serve-export.mjs --port ${port}`,
    url: `http://127.0.0.1:${port}${basePath}/`,
    reuseExistingServer: false,
  },
});
