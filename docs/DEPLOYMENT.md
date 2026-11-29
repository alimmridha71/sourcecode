# Deployment — Cloudflare Workers (OpenNext)

The app is deployed as a Cloudflare Worker using `@opennextjs/cloudflare`. Configuration lives in `wrangler.jsonc` and `open-next.config.ts`.

> **Windows note:** `opennextjs-cloudflare build` creates symlinks. On Windows this fails with `EPERM: operation not permitted, symlink` unless **Developer Mode** is on (Settings → System → For developers) or you run an elevated shell. Building in WSL, macOS, Linux, or the included GitHub Actions workflow (`.github/workflows/ci.yml`) avoids this.

## 1. Prerequisites

- A Cloudflare account with Workers and R2 enabled
- A Supabase project, set up per [DATABASE_SETUP.md](DATABASE_SETUP.md)
- Node.js 20.9+ (24 recommended)

## 2. Cloudflare R2

1. Create a **private** bucket for source code, e.g. `sourcehub-files`. Do **not** enable public access or an r2.dev URL on it.
2. Create a **public** bucket for thumbnails and screenshots, e.g. `sourcehub-assets`. Enable an r2.dev URL or attach a custom domain such as `assets.example.com`; that URL is `R2_PUBLIC_ASSETS_URL`.
3. Under **R2 → Manage API tokens**, create a token with *Object Read & Write* on both buckets. This gives you `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
4. Add a CORS policy to **both** buckets so the admin's browser can upload directly (presigned PUT):

```json
[
  {
    "AllowedOrigins": ["https://shop.example.com", "http://localhost:3000"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

How downloads and uploads use R2:

- **Downloads:** the Worker generates a signed GET URL that is valid for 5 minutes (configurable from 30 to 900 seconds in Admin → Settings → Security). It does so only after authorization and after recording the download.
- **Uploads:** the browser sends the file straight to R2 using a presigned PUT. The server then checks the object's size and magic bytes before recording it.

## 3. Configure variables and secrets

Variables are set in two different ways:

- **Non-secret values** go in `wrangler.jsonc` → `vars`. Update `NEXT_PUBLIC_APP_URL` to your domain.
- **`NEXT_PUBLIC_*` values** are inlined at **build time**, so they must also be present in the environment where you run the build (`.env.production` locally, or CI variables).

Set each secret once per environment:

```bash
npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
npx wrangler secret put NEXT_PUBLIC_SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put R2_BUCKET_NAME
npx wrangler secret put R2_PUBLIC_BUCKET_NAME
npx wrangler secret put R2_PUBLIC_ASSETS_URL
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
```

For the preview environment, add `--env preview` to each command.

For production, switch both gateways out of sandbox mode by setting `SSLCOMMERZ_SANDBOX` and `BKASH_SANDBOX` to `"false"` in `vars`.

Never commit `.env*`, `.dev.vars` or any credentials file; `.gitignore` already excludes them. For local Workers preview, put the variables in `.dev.vars`.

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
- auto-cancels orders left unpaid for 48 hours

Call it once a day from any scheduler: a separate Cloudflare Worker with a Cron Trigger, GitHub Actions `schedule:`, or an uptime pinger. Download checks never depend on this job, because they compare expiry dates live.

## 7. After deploying

1. Register Stripe's webhook endpoint `https://<domain>/api/payments/stripe/webhook` (see [PAYMENT_SETUP.md](PAYMENT_SETUP.md)).
2. Open **Admin → Settings → Integrations**: every integration should show as configured.
3. Make one real low-value purchase on each gateway, then refund it.
