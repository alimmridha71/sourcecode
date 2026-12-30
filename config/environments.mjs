// Deployment environments — the single source of truth for build and deploy checks.
// Contains NO secrets: Supabase project refs and public URLs only.
//
// Used by scripts/cf-build-clean.mjs (build guards) and scripts/check-worker-secrets.mjs (pre-deploy check).
// To add a custom domain later: add its https URL to `appUrls` (or set SOURCEHUB_EXTRA_APP_URLS, comma-separated).

export const ENVIRONMENTS = {
  production: {
    worker: "sourcehub",
    cronWorker: "sourcehub-cron", // workers/cron/wrangler.jsonc
    wranglerEnv: null, // top-level config in wrangler.jsonc
    supabaseRef: "hummczdommcrusxbleog",
    appUrls: ["https://sourcehub.flixbangla.workers.dev", "https://sourcekori.com", "https://www.sourcekori.com"],
    envFile: ".env.local",
  },
  staging: {
    worker: "sourcehub-staging",
    cronWorker: "sourcehub-cron-staging",
    wranglerEnv: "staging",
    supabaseRef: "irgwjoegfbrkjaulldsu",
    appUrls: ["https://sourcehub-staging.flixbangla.workers.dev", "http://localhost:8787"],
    envFile: ".env.staging",
  },
};

/** The ONLY variables allowed into the build (they are inlined into server AND browser code). */
export const PUBLIC_ALLOWLIST = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_GOOGLE_AUTH_ENABLED", "NEXT_PUBLIC_ALLOW_INDEXING"];
export const PUBLIC_REQUIRED = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_APP_URL"];

/** Worker secrets each environment must have before a deploy (names only). */
export const REQUIRED_WORKER_SECRETS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "FILE_URL_SECRET", "CRON_SECRET"];
/** Optional secrets: reported when missing, never required. */
export const OPTIONAL_WORKER_SECRETS = [
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "ADMIN_NOTIFICATION_EMAIL",
  "RESEND_WEBHOOK_SECRET",
  "SSLCOMMERZ_STORE_ID",
  "SSLCOMMERZ_STORE_PASSWORD",
  "BKASH_APP_KEY",
  "BKASH_APP_SECRET",
  "BKASH_USERNAME",
  "BKASH_PASSWORD",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ANTHROPIC_API_KEY",
];

export function allowedAppUrls(envName) {
  const extra = (process.env.SOURCEHUB_EXTRA_APP_URLS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [...ENVIRONMENTS[envName].appUrls, ...extra];
}

/** Supabase project ref from a URL like https://<ref>.supabase.co */
export function supabaseRefOf(url) {
  const m = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url ?? "");
  return m ? m[1] : null;
}

/** What kind of Supabase key this is — used to stop a secret key from ever being made public. */
export function supabaseKeyKind(key) {
  if (!key) return "missing";
  if (key.startsWith("sb_secret_")) return "secret";
  if (key.startsWith("sb_publishable_")) return "publishable";
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      if (payload.role === "service_role") return "secret";
      if (payload.role === "anon") return "legacy-anon";
    } catch {
      /* fall through */
    }
  }
  return "unknown";
}
