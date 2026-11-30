# Deployment — Cloudflare Workers (OpenNext)

The app is deployed as a Cloudflare Worker using `@opennextjs/cloudflare`. Configuration lives in `wrangler.jsonc` and `open-next.config.ts`.

> **Windows note:** `opennextjs-cloudflare build` (`npm run cf:build`) creates symlinks and fails on Windows with `EPERM: operation not permitted, symlink` unless **Developer Mode** is on. Use `npm run cf:build:win` instead (copies instead of symlinking; verified 2026-11-30), or build in WSL, macOS, Linux or the GitHub Actions workflow.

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

Verified on 2026-11-30 for `sourcecode`: r2.dev access **disabled**, **no** custom domains, bucket reachable (2 test objects).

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
- **`NEXT_PUBLIC_*` values** are inlined at **build time**, so they must also be present in the environment where you run the build (`.env.production` locally, or CI variables).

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

For the preview environment, add `--env preview` to each command.

For production, switch both gateways out of sandbox mode by setting `SSLCOMMERZ_SANDBOX` and `BKASH_SANDBOX` to `"false"` in `vars`.

Never commit `.env*`, `.dev.vars` or any credentials file; `.gitignore` already excludes them. For local Workers preview, put the variables in `.dev.vars`.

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
- Database: `supabase/rollback/20261130000008_security_hardening.down.sql` undoes migration 8. It keeps the payment review data. Afterwards delete its row from `public._sourcehub_migrations`.
- Supabase keys: legacy keys can be re-enabled (Settings → API Keys). Only do this as a last resort, because it revives the exposed key.

## Important: build without .env files

`@opennextjs/cloudflare` copies every value from `.env` / `.env.local` into the Worker bundle. Always build with `npm run cf:build:clean` (production) or `npm run cf:build:staging`: they hide `.env*` files during the build, pass in only `NEXT_PUBLIC_*`, and refuse to finish if anything else ends up in the bundle. Server secrets must be Worker secrets.

## 4. Build and deploy

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run deploy              # opennextjs-cloudflare build && deploy
npm run deploy:preview      # deploys the "preview" environment
npm run preview             # local Workers runtime (needs workerd; run `npm install-scripts approve workerd` if install scripts were blocked)
```

## 5. Custom domain

In `wrangler.jsonc`, add:

```jsonc
"routes": [{ "pattern": "shop.example.com", "custom_domain": true }]
```

Then redeploy and update `NEXT_PUBLIC_APP_URL`, the Supabase Auth Site URL and redirect URLs, the R2 CORS origins, and the payment-gateway callback URLs.

## 6. Scheduled maintenance

`POST /api/cron/maintenance` with `Authorization: Bearer $CRON_SECRET` does three things:

- expires memberships and time-limited entitlements
- emails "membership expiring" reminders 3 days ahead
- auto-cancels orders left unpaid for 48 hours (a payment that arrives later goes to the payment review queue — it never grants access to a cancelled order)
- sends quiet incomplete-order leads to the n8n/Make webhook, if one is set

Call it once a day from any scheduler: a separate Cloudflare Worker with a Cron Trigger, GitHub Actions `schedule:`, or an uptime pinger. Download checks never depend on this job, because they compare expiry dates live.

## 7. After deploying

1. Register Stripe's webhook endpoint `https://<domain>/api/payments/stripe/webhook` (see [PAYMENT_SETUP.md](PAYMENT_SETUP.md)).
2. Open **Admin → Settings → Integrations**: every integration should show as configured.
3. Make one real low-value purchase on each gateway, then refund it.
