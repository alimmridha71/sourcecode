import { defineConfig } from "vitest/config";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Integration tests against the STAGING Supabase project (never production).
 * Run: npx vitest run -c vitest.staging.config.ts
 */
const env: Record<string, string> = {};
if (existsSync(".env.staging")) {
  for (const line of readFileSync(".env.staging", "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.startsWith("#")) env[line.slice(0, i)] = line.slice(i + 1);
  }
}
if (!env.SUPABASE_STAGING_PROJECT_REF || !env.NEXT_PUBLIC_SUPABASE_URL?.includes(env.SUPABASE_STAGING_PROJECT_REF)) {
  throw new Error("Refusing to run: .env.staging must point at the staging Supabase project.");
}

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/staging/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: { ...env, NEXT_PUBLIC_APP_URL: env.NEXT_PUBLIC_APP_URL ?? "https://sourcehub-staging.flixbangla.workers.dev" },
  },
});
