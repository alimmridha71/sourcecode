# SourceHub — production launch steps

Code, staging and tests are done. What remains is **your** steps (credentials, plan, content) and one approved launch. Run the steps in this order; each says how to check it.

## A. Before launch day (owner)

| # | Step | Check |
| --- | --- | --- |
| 1 | **Upgrade Cloudflare to Workers Paid** (Workers → Plans). On the Free plan, pages exceed the 10 ms CPU limit, and visitors get Error 1102 pages under normal use: 9 such errors in a single short staging check. | `npm run launch:verify -- https://sourcehub-staging.flixbangla.workers.dev --expect-noindex` shows no "platform 5xx retried" line |
| 2 | **Push the code:** `git push origin main` | GitHub → Actions → CI is green |
| 3 | **Add your real products** in Admin → Products: files, prices, images. Every current product is a DEMO product. | Admin → Products lists your products |
| 4 | **Payments.** Get live credentials from SSLCommerz, bKash and/or Stripe (sandbox first, if you want to test: `docs/PAYMENT_SETUP.md`). Or enter a bKash/Nagad number in Admin → Settings for manual payments. | The checkout shows the payment method |
| 5 | **Email.** In Resend, add your domain and add the DNS records it shows (SPF, DKIM, MX for `send.`). Create a new API key and delete the one pasted in chat. | Resend shows the domain as *Verified* |
| 6 | **Production database connection string.** Supabase (production project) → Connect → Session pooler → copy the URI | — |

## B. Launch (needs your approval; about 15 minutes)

Run in one terminal. The connection string stays in this shell only.

```powershell
$env:SUPABASE_DB_URL = "<production session pooler URI>"
```

1. Set the production Worker secrets. Each command prompts for its value:
   ```powershell
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put EMAIL_FROM
   npx wrangler secret put ADMIN_NOTIFICATION_EMAIL
   npx wrangler secret put RESEND_WEBHOOK_SECRET
   ```
   Add the gateway secrets you have too (`SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `BKASH_*`, `STRIPE_*`). In `wrangler.jsonc`, set `SSLCOMMERZ_SANDBOX` / `BKASH_SANDBOX` to `"false"` for live keys.
2. Run the migration preflight (read-only): `node scripts/db-apply.mjs --dry-run`
   - Expect: `applied (7/9)`, pending 0008 and 0009, `✓ preflight OK`.
3. Take a backup: Supabase → Database → Backups.
4. Build and check: `npm run cf:build:clean`, then `npm run check:secrets:production`.
5. Upload without going live: `npx opennextjs-cloudflare upload`. Note the version ID.
6. Migrate: `node scripts/db-apply.mjs --confirm-production=hummczdommcrusxbleog`
7. Go live: `npx wrangler versions deploy <version-id>@100% -y`
8. Verify: `npm run launch:verify -- https://sourcehub.flixbangla.workers.dev`. It must end with `✓ all checks passed`.
9. Remove the demo/test data. Run it first as a dry run, then apply:
   ```powershell
   npm run launch:cleanup
   npm run launch:cleanup -- --apply --confirm-production=hummczdommcrusxbleog
   ```
   The cleanup refuses if no real product exists yet, and if a real customer used a demo product.
10. Turn on hourly maintenance: GitHub → Settings → Secrets and variables → Actions. Add the secret `PRODUCTION_CRON_SECRET` (the production Worker's `CRON_SECRET`) and the variable `PRODUCTION_APP_URL` = `https://sourcehub.flixbangla.workers.dev`. Then Actions → *Maintenance (production)* → *Run workflow*. Every job should print `HTTP 200`.
11. Make one real low-value purchase per payment method, then refund it in Admin → Orders.

## C. If something goes wrong

- **Code:** `npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2`. Never roll back to `abc47ade` or `ded1fc23`.
- **Database:** run the down scripts newest first, as in `docs/PRODUCTION_MIGRATION.md` → Rollback. Restore the backup from step 3 if data was damaged.

Details: `docs/PRODUCTION_MIGRATION.md`, `docs/PAYMENT_SETUP.md`, `docs/DEPLOYMENT.md`, `RELEASE_READINESS.md`.
