# Deployment — Cloudflare Workers (OpenNext)

> **Status summary (2026-11-30):** The production emergency release was completed on 2026-11-30: the production Worker runs clean build version `d7defa3b`, the exposed legacy Supabase keys are revoked (legacy keys disabled), and the test passwords have been rotated. Migration 8 is **not applied** to production, and the latest marketplace security patch is **not deployed**. Staging remains separately deployed (`sourcehub-staging`, migrations 1–8). Still open: payment gateway sandbox testing (incomplete); Resend and custom domain (not configured); owner-only GitHub/Supabase/Cloudflare/R2 credential revocations (pending); daily maintenance scheduler (not configured); CI deploy token `CLOUDFLARE_API_TOKEN` (missing).

The app is deployed as a Cloudflare Worker using `@opennextjs/cloudflare`. Configuration lives in `wrangler.jsonc` and `open-next.config.ts`.

> **Windows:** all build scripts (`npm run cf:build`, `cf:build:clean`, `cf:build:staging`, `deploy`, `deploy:staging`) go through `scripts/cf-build-clean.mjs`, which applies the symlink workaround on Windows. They work without Developer Mode (verified 2026-11-30). Running `opennextjs-cloudflare build` directly is not supported (see "Security rules").

## Current deployment state (verified 2026-11-30)

| | Production | Staging |
| --- | --- | --- |
| Worker | `sourcehub` → https://sourcehub.flixbangla.workers.dev | `sourcehub-staging` → https://sourcehub-staging.flixbangla.workers.dev |
| Live version | `d7defa3b-497f-4c9c-9941-82ac89128ff2` — app commit `715bd15`, clean build, rotated secrets (emergency release completed 2026-11-30) | `9ae30fb7-f898-4aa4-9064-1756aad8fc14` — marketplace security patch |
| Supabase | `sourcecode` (Sydney), migrations 1–7 (**migration 8 not applied**), legacy keys disabled | `sourcecode-staging` (Singapore), migrations 1–8, legacy keys disabled |
| R2 bucket (binding `FILES`) | `sourcecode` (private) | `sourcecode-staging` (private) |
| Rate limiter `EDGE_LIMITER` | namespace 2001 — in config, **not yet deployed** (ships with the marketplace release) | namespace 2002, deployed |
| Custom domain | none | none |
| Scheduler for `/api/cron/maintenance` | **not configured** | not configured |
| CI deploy | manual only; **blocked: `CLOUDFLARE_API_TOKEN` secret missing** | — (deployed from a local machine) |

The latest marketplace code is **not** in production. See `RELEASE_READINESS.md`.

## 1. Prerequisites

- A Cloudflare account with Workers and R2 enabled
- A Supabase project, set up per [DATABASE_SETUP.md](DATABASE_SETUP.md)
- Node.js 20.9+ (24 recommended)

## 2. Cloudflare R2

### Recommended (used in production): one **private** bucket + Worker binding

`wrangler.jsonc` binds the bucket to the Worker as `FILES`:

```jsonc
"r2_buckets": [{ "binding": "FILES", "bucket_name": "sourcecode" }]
```

No R2 API keys are needed in this mode. Everything leaves the bucket through the Worker:

| Key prefix | What | Served by | Who can get it |
| --- | --- | --- | --- |
| `images/…` | product thumbnails, screenshots | `GET /api/assets/images/…` (image content types only) | anyone |
| `products/…` | paid source files | `GET /api/files/download?t=…` | only with a short-lived HMAC token issued by `/api/downloads` after the entitlement check |

Uploads from the admin panel go to `/api/admin/upload?t=…` (signed, admin-only). Set `FILE_URL_SECRET` (a long random value) as a secret — it signs those tokens.

**Keep the bucket private** — check and, if needed, fix it with:

```bash
npx wrangler r2 bucket dev-url get sourcecode       # must say: "Public access via the r2.dev URL is disabled."
npx wrangler r2 bucket dev-url disable sourcecode   # if it was enabled
npx wrangler r2 bucket domain list sourcecode       # must list no custom domains
npx wrangler r2 bucket info sourcecode              # real connection test (object count, size)
```

Verified on 2026-11-30 for `sourcecode` and `sourcecode-staging`: r2.dev access **disabled**, **no** custom domains, buckets reachable.

### Migration plan if a source bucket was ever public

1. `npx wrangler r2 bucket dev-url disable <bucket>` and remove any custom domain (`wrangler r2 bucket domain remove`).
2. Assume every file that was in it may have been copied: re-check access logs if available, and consider rotating license keys for those products.
3. If you prefer a fresh bucket: `npx wrangler r2 bucket create sourcehub-private` (never enable dev-url), copy objects with `wrangler r2 object get/put` (or rclone with a temporary R2 token), change `bucket_name` in `wrangler.jsonc`, deploy, confirm downloads work, then delete the old bucket.
4. Never use `R2_PUBLIC_ASSETS_URL` / a public bucket for anything under `products/`.

### Optional: S3 API mode

If the app runs outside Workers, it can use R2's S3 API with `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` (and `R2_ENDPOINT`). The private-bucket rules above still apply. These keys are **not** needed on Workers.

## 3. Configure variables and secrets

Variables are set in two different ways:

- **Non-secret values** go in `wrangler.jsonc` → `vars`. Update `NEXT_PUBLIC_APP_URL` to your domain.
- **`NEXT_PUBLIC_*` values** are inlined at **build time** (in server code too), so the build must see them. The clean build reads them from `.env.local` (production), `.env.staging` (staging), a file passed with `--from`, or, when no file exists (CI), the process environment. They are also set as Worker secrets so runtime code sees the same values.
- **Changing a `NEXT_PUBLIC_*` value (e.g. rotating the Supabase publishable key) needs a rebuild and redeploy.** Updating the Worker secret alone is not enough.

Set each secret once per environment:

```bash
npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
npx wrangler secret put NEXT_PUBLIC_SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put FILE_URL_SECRET            # signs download/upload links (R2 binding mode)
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM                 # e.g. "SourceHub <orders@example.com>"
npx wrangler secret put ADMIN_NOTIFICATION_EMAIL
npx wrangler secret put SSLCOMMERZ_STORE_ID
npx wrangler secret put SSLCOMMERZ_STORE_PASSWORD
npx wrangler secret put BKASH_APP_KEY
npx wrangler secret put BKASH_APP_SECRET
npx wrangler secret put BKASH_USERNAME
npx wrangler secret put BKASH_PASSWORD
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put CRON_SECRET
npx wrangler secret put ANTHROPIC_API_KEY          # optional: AI chat assistant uses Claude; without it, catalogue answers
```

Optional non-secret variable: `CSP_REPORTS=1` turns on Content-Security-Policy-Report-Only violation reports to `/api/csp-report` (Workers logs).

For staging, add `--env staging` to each command. (The `preview` environment in `wrangler.jsonc` is an unused template: it has no R2 or rate-limit bindings. Use staging instead.)

For production, switch both gateways out of sandbox mode by setting `SSLCOMMERZ_SANDBOX` and `BKASH_SANDBOX` to `"false"` in `vars`.

Never commit `.env*`, `.dev.vars*` or any credentials file; `.gitignore` already excludes them. For local Workers runs, put the variables in `.dev.vars` (production config) or `.dev.vars.staging`.

### Environment variable reference

Names only. Values live in Worker secrets, `wrangler.jsonc` vars, or git-ignored local files (`.env.local`, `.env.staging`). Every variable the code reads is listed in `.env.example` (checked 2026-11-30).

| Variable | Kind | Purpose | Production | Staging |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | build input + Worker secret | Supabase project URL | set | set |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | build input + Worker secret | Supabase **publishable** key (`sb_publishable_…`) | set (rotated) | set (rotated) |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret | Supabase **secret** key (`sb_secret_…`), server only | set (rotated) | set (rotated) |
| `NEXT_PUBLIC_APP_URL` | build input + `wrangler.jsonc` var | Public site URL | set | set |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | build input | Show Google login (`true`/`false`) | `false` | `false` |
| `FILE_URL_SECRET` | Worker secret | Signs download/upload links | set (rotated) | set (rotated) |
| `CRON_SECRET` | Worker secret | Protects `/api/cron/maintenance` | set (rotated) | set (rotated) |
| `SSLCOMMERZ_SANDBOX`, `BKASH_SANDBOX` | `wrangler.jsonc` var | Gateway sandbox mode | `true` | `true` |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` | Worker secret | SSLCommerz | **not set** | **not set** |
| `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` | Worker secret | bKash tokenized checkout | **not set** | **not set** |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Worker secret | Stripe | **not set** | **not set** |
| `NAGAD_MERCHANT_ID`, `NAGAD_MERCHANT_NUMBER`, `NAGAD_PRIVATE_KEY` | Worker secret | Direct Nagad (disabled in this build) | not used | not used |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | Worker secret | Email via Resend; admin alerts | **not set** | **not set** |
| `ANTHROPIC_API_KEY` | Worker secret (optional) | Claude answers in the chat assistant | not set | not set |
| `CSP_REPORTS` | var (optional) | `1` = send CSP violation reports to `/api/csp-report` | not set | not set |
| `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | env (S3 mode only) | R2 over the S3 API — **not used on Workers** (binding `FILES` instead) | not used | not used |
| `R2_PUBLIC_BUCKET_NAME`, `R2_PUBLIC_ASSETS_URL` | env (optional, legacy) | Separate public image bucket — **not used** (images are served from `images/` in the private bucket) | not used | not used |

Local-only (never deployed): `E2E_*` (test accounts for e2e tests, `.env.local`), `STAGING_*` and `SUPABASE_STAGING_*` (`.env.staging`). GitHub Actions needs the secret `CLOUDFLARE_API_TOKEN` and the variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` — **none are set yet**.

## Staging

A separate staging stack exists: Worker `sourcehub-staging`, bucket `sourcecode-staging`, Supabase project `sourcecode-staging` (see `STAGING_REPORT.md`). Its settings live in the git-ignored `.env.staging`; its Worker secrets are set with `--env staging`.

```bash
npm run deploy:staging        # clean staging build + deploy
npm run test:staging          # payment tests against the staging database
npx wrangler dev --env staging --port 8787   # local Worker using the REAL staging bucket ("remote": true)
npm run test:staging:ui       # R2 + admin journeys through the UI
```

## Security rules for every deploy (since 2026-11-30)

- **Never** run `opennextjs-cloudflare build` directly. Use `npm run cf:build`, `npm run cf:build:staging`, `npm run deploy` or `npm run deploy:staging`. They all go through `scripts/cf-build-clean.mjs`, which builds without `.env` files and refuses to finish if a secret ends up in the bundle. This also works on Windows (no more `EPERM`).
- Server secrets live only as Worker secrets: `npx wrangler secret put NAME [--env staging]`, or for a versioned release `npx wrangler versions secret bulk file.json`.
- **CI never deploys on push.** Production deploys are manual: GitHub → Actions → CI → *Run workflow* on `main`, typing `deploy-production`. They need the repository secret `CLOUDFLARE_API_TOKEN` and the variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key) and `NEXT_PUBLIC_APP_URL`.
- `npm run cf:build:staging` rewrites `.next` with staging values. Run `npm run build` again before `npm run test:e2e` against production data.
- **Emergency secret release** (current production version, new credentials only): see [EMERGENCY_RELEASE.md](EMERGENCY_RELEASE.md).

### Scanning the deployed Worker

```bash
# downloads the live code with your wrangler login and scans it; prints names only
node -e "const fs=require('fs');const t=fs.readFileSync(process.env.APPDATA+'/xdg.config/.wrangler/config/default.toml','utf8').match(/oauth_token\s*=\s*\"([^\"]+)\"/)[1];fetch('https://api.cloudflare.com/client/v4/accounts/0de6a1f49b163f1a4294bab2f72f38d6/workers/scripts/sourcehub/content/v2',{headers:{Authorization:'Bearer '+t}}).then(async r=>fs.writeFileSync('deployed.bundle',Buffer.from(await r.arrayBuffer())))"
node scripts/scan-secrets.mjs deployed.bundle   # expect: no secrets found
rm deployed.bundle
```
(On macOS/Linux, the wrangler config lives in `~/.config/.wrangler/config/default.toml` or `~/.wrangler/config/default.toml`.)

### Rollback

- Worker: `npx wrangler deployments status` shows the live version, and `npx wrangler rollback <version-id>` goes back. Write down the live version id **before** every deploy.
  - **Production's safe rollback target today is `d7defa3b-497f-4c9c-9941-82ac89128ff2`.**
  - **Never roll back production to `abc47ade-…` or `ded1fc23-…`.** They carry the old exposed secrets and only work if the legacy Supabase keys are re-enabled (see `EMERGENCY_RELEASE.md` → Rollback).
  - On staging, don't roll back to `be6e5a4e-…` (old staging keys).
- Database: `supabase/rollback/20261130000008_security_hardening.down.sql` undoes migration 8. It keeps the payment review data. Afterwards delete its row from `public._sourcehub_migrations`. Roll the **code back first** (the new code expects migration 8), then the database.
- Supabase legacy keys: re-enabling them (one switch, Settings → API Keys) brings back **both** old keys, including the **exposed service-role key, which gives full database access bypassing RLS**. Don't do it. If it is ever unavoidable, keep it as short as possible, then disable again and verify the old key returns 401.

## Important: build without .env files

`@opennextjs/cloudflare` copies every value from `.env` / `.env.local` into the Worker bundle. Always build with `npm run cf:build:clean` (production) or `npm run cf:build:staging`: they hide `.env*` files during the build, pass in only `NEXT_PUBLIC_*`, and refuse to finish if anything else ends up in the bundle. Server secrets must be Worker secrets.

## 4. Build and deploy

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run deploy              # clean production build (no .env files, secret scan) && deploy — production needs owner approval
npm run deploy:staging      # clean staging build && deploy to sourcehub-staging
npm run preview             # clean build + local Workers runtime (needs workerd; run `npm install-scripts approve workerd` if install scripts were blocked)
```

## 5. Custom domain

In `wrangler.jsonc`, add:

```jsonc
"routes": [{ "pattern": "shop.example.com", "custom_domain": true }]
```

Then rebuild and redeploy (the URL is inlined at build time), and update `NEXT_PUBLIC_APP_URL` (in `wrangler.jsonc` vars and the Worker secret/build input), the Supabase Auth Site URL and redirect URLs, and the payment-gateway callback URLs. No R2 CORS is needed: uploads and downloads go through the Worker. **Not configured yet** — there is no domain on the Cloudflare account.

## 6. Scheduled maintenance

`POST /api/cron/maintenance` with `Authorization: Bearer $CRON_SECRET` does four things:

- expires memberships and time-limited entitlements
- emails "membership expiring" reminders 3 days ahead
- auto-cancels orders left unpaid for 48 hours (a payment that arrives later goes to the payment review queue — it never grants access to a cancelled order)
- sends quiet incomplete-order leads to the n8n/Make webhook, if one is set

Call it once a day from any scheduler: a separate Cloudflare Worker with a Cron Trigger, GitHub Actions `schedule:`, or an uptime pinger. Download checks never depend on this job, because they compare expiry dates live. **Not configured yet** on production or staging (`CRON_SECRET` is set on both Workers).

## 7. After deploying

1. Register Stripe's webhook endpoint `https://<domain>/api/payments/stripe/webhook` (see [PAYMENT_SETUP.md](PAYMENT_SETUP.md)).
2. Open **Admin → Settings → Integrations**: every integration should show as configured.
3. Make one real low-value purchase on each gateway, then refund it.
