import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/db/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key-000000000000000000",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key-0000000000000",
      STRIPE_SECRET_KEY: "sk_test_dummy_for_signature_tests",
      STRIPE_WEBHOOK_SECRET: "whsec_test_secret_for_unit_tests",
    },
  },
});
