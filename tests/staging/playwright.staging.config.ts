import { defineConfig, devices } from "@playwright/test";

/** Staging journeys against a local `wrangler dev --env staging` (real staging R2 + staging Supabase). */
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [["list"]],
  use: { baseURL: process.env.STAGING_BASE_URL ?? "http://localhost:8787", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
});
