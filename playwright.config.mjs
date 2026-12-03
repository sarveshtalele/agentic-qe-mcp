// Created 2026-12-03 22:23 IST by agentic-qe-mcp 0.1.0.
// Playwright end-to-end tests of the live dashboard (test/dashboard.spec.mjs). Run: npm run test:e2e
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  testMatch: "*.spec.mjs",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"], ["junit", { outputFile: "results/playwright.xml" }], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: { browserName: "chromium", headless: true, screenshot: "on", trace: "retain-on-failure" }
});
