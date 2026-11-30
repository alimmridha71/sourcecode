# Release readiness — SourceHub

> **Status summary (2026-11-30):** The production emergency release was completed on 2026-11-30: the production Worker runs clean build version `d7defa3b`, the exposed legacy Supabase keys are revoked (legacy keys disabled), and the test passwords have been rotated. Migration 8 is **not applied** to production, and the latest marketplace security patch is **not deployed**. Staging remains separately deployed (`sourcehub-staging`, migrations 1–8). Still open: payment gateway sandbox testing (incomplete); Resend and custom domain (not configured); owner-only GitHub/Supabase/Cloudflare/R2 credential revocations (pending); daily maintenance scheduler (not configured); CI deploy token `CLOUDFLARE_API_TOKEN` (missing).

_Reconciled with the live systems on 2026-11-30 (read-only checks of Cloudflare, Supabase and GitHub). No secret values appear in this document._

> **The marketplace is NOT production-ready.** Production runs an older app version with clean, rotated credentials. The current marketplace code runs only on staging. Payment gateways are untested; email, a custom domain and the daily scheduler are not set up; and several owner-only credential revocations are still open.

## 1. Current production state

| Item | State |
| --- | --- |
| URL | https://sourcehub.flixbangla.workers.dev (workers.dev; no custom domain) |
| Worker version | **`d7defa3b-497f-4c9c-9941-82ac89128ff2`** — app commit `715bd15`, clean build (live code scanned: no secrets), rotated Worker secrets |
| How it got there | **Emergency security release, completed 2026-11-30** (`docs/EMERGENCY_RELEASE.md`) |
| Database | Supabase `sourcecode` (Sydney): migrations **1–7**. **Migration 8 NOT applied** (no `payment_reviews`). |
| Supabase keys | New publishable `rotated_2026_11_30_pub` and secret `rotated_2026_11_30_srv` in use. **Legacy keys disabled, so the exposed service-role key is revoked** (verified 401). |
| Test accounts | `admin.test@sourcehub.test` (super admin), `customer.test@sourcehub.test`. Passwords **rotated** 2026-11-30; values only in git-ignored `.env.local` (and the owner's `credential.md`). |
| Marketplace security patch | **Not deployed** (commit `be05e01` is in GitHub). |
| Payments | No gateway credentials; manual bKash/Nagad switched off (no number). **Customers cannot pay online.** |
| Email | Resend **not configured**: no emails are sent. |
| Scheduler | `/api/cron/maintenance` **not called by anything**. |
| Contact settings | Set by the owner (support email, phone, WhatsApp `8801716779220`); WhatsApp button verified. |
| Data | Test accounts, DEMO products/reviews, coupon `WELCOME10`, test ZIPs — no real customers or orders. |

## 2. Current staging state

| Item | State |
| --- | --- |
| URL | https://sourcehub-staging.flixbangla.workers.dev |
| Worker version | `9ae30fb7-f898-4aa4-9064-1756aad8fc14` — marketplace security patch, clean build |
| Database | Supabase `sourcecode-staging` (Singapore): migrations **1–8** |
| Keys | Rotated keys in use; legacy keys disabled |
| Bucket | `sourcecode-staging` (private) |
| Separate from production | Yes: own Worker, database, bucket, secrets and test accounts (`staging.*@sourcehub.test`); no production data |
| Verified | e2e 68/68 against the deployed Worker; payments 8/8 (real DB, simulated provider answers); real-R2 UI journeys 13/13; rate-limit outage test; strict CSP with zero violations |
| Not verified | Gateway sandbox round trips, real email delivery, n8n delivery, Claude mode of the assistant |

## 3. Completed security remediation (2026-11-30)

- Secret exposure confirmed by scanning the live production code. Inventory and statuses (names only) are in `docs/SECURITY_CHECKLIST.md` → *Secret exposure incident*.
- **Production:** clean rebuild of the same app version, deployed as `d7defa3b`. Rotated Supabase keys, `FILE_URL_SECRET` and `CRON_SECRET`. **Legacy Supabase keys disabled** (old service-role key rejected as `apikey` and as `Bearer`).
- **Test passwords rotated** (production and staging). Old ones verified rejected.
- **Staging:** same rotation, rehearsed first; fully retested afterwards.
- **Build safety:** every Cloudflare build (`cf:build`, `deploy`, `deploy:staging`, CI) excludes `.env` files and fails if any known secret is in the output (`scripts/cf-build-clean.mjs`, `scripts/scan-secrets.mjs`).
- **CI:** pushes never deploy. Production deploys are manual (typed confirmation `deploy-production`).
- **Clean history:** git history (15 commits, every object), all CI logs and the staging Worker were scanned; no secrets found.

## 4. Pending owner actions

| # | Action | Where | Notes |
| --- | --- | --- | --- |
| 1 | Revoke the GitHub token pasted in chat | GitHub → Settings → Developer settings → Tokens | **Still valid on 2026-11-30.** Create a fine-grained, repo-only token if one is needed. |
| 2 | Revoke the Supabase personal access token pasted in chat | Supabase → Account → Access Tokens | **Still valid on 2026-11-30.** Also used for scripted migrations; create a new one for the migration 8 release. |
| 3 | Confirm the pasted Cloudflare API tokens are deleted | Cloudflare → My Profile → API Tokens | Both fail verification on 2026-11-30 |
| 4 | Delete the pasted R2 access key | Cloudflare → R2 → Manage API tokens | The app uses the R2 binding, no keys needed |
| 5 | Change the Supabase account password; enable 2FA on Supabase, GitHub, Cloudflare | Account settings | The password was shared in chat |
| 6 | Move `credential.md` into a password manager and delete the file | Local file outside the repo | Contains plaintext test passwords and tokens |
| 7 | Approve the marketplace release | — | After the blockers in section 5 |
| 8 | Remove test data before launch | Admin dashboard / Supabase | Test accounts, DEMO products and reviews, `WELCOME10`, test ZIPs |

## 5. Pending integrations

| Integration | Needed for | State |
| --- | --- | --- |
| SSLCommerz, bKash, Stripe **sandbox** credentials | Verifying real payment round trips on staging | **Missing — sandbox testing incomplete** |
| Live gateway credentials | Taking online payments | Missing (only after sandbox tests pass) |
| Manual bKash/Nagad number | Taking payments without a gateway | Not entered |
| Resend (`RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`) + verified sending domain; Supabase SMTP via Resend | Order, download, payment-review and auth emails | **Not configured** |
| Custom domain (Cloudflare zone) | Production (and staging) addresses | **Not configured** |
| Daily scheduler for `/api/cron/maintenance` | Expiry, reminders, auto-cancel, lead webhook | **Not configured** |
| GitHub secret `CLOUDFLARE_API_TOKEN` + variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | Manual deploys from GitHub Actions | **Missing** |
| n8n / Make webhook URL (optional) | Automatic recovery messages | Not configured |
| `ANTHROPIC_API_KEY` (optional) | Claude answers in the chat | Not configured (catalogue mode works) |

## 6. Migration 8 release procedure (marketplace release)

Releases commit `be05e01` (or later) and migration `20261130000008_security_hardening.sql` to production. **Requires owner approval. Do not start while blockers 1–3 of section 4 and the sandbox tests in section 5 are open.**

Ordering rule:
- The **new code needs migration 8** (the `payment_reviews` table and the new payment functions), so **migrate first and deploy immediately after**.
- The **old code does not fully work with migration 8** (review edits fail, because it writes locked columns), so if rolling back: **code first, then database** (section 8).

1. **Record rollback points:** `npx wrangler deployments status` (expect `d7defa3b…`) and the production migration list (`select name from public._sourcehub_migrations`).
2. **Back up the database:** `npx supabase db dump --linked > backup-YYYYMMDD.sql` (or a dashboard backup). Store it outside the repo.
3. **Final staging check** on the exact commit: `npm run deploy:staging`, `npm run test:staging`, e2e against staging.
4. **Clean production build:** `npm run cf:build:clean`. It must end with `secret scan: clean`, and `.env.local` must hold the rotated publishable key.
5. **Upload (not live):** `node node_modules/@opennextjs/cloudflare/dist/cli/index.js upload`. Note the version ID, and check with `npx wrangler versions view <id>` that the five Worker secrets are present (inherited from `d7defa3b`).
6. **Apply migration 8:** `npm run db:migrate` (with a fresh Supabase access token, or `SUPABASE_DB_URL`). It applies only 0008 and reloads the API schema cache.
7. **Deploy at once:** `npx wrangler versions deploy <id>@100% -y`. Between steps 6 and 7 the old code runs on the new schema. Payments are held for review (no access granted) and review edits can fail, so keep this window short.
8. **Verify:**
   - public pages return 200, and the `Content-Security-Policy` header has a nonce;
   - `E2E_BASE_URL=https://sourcehub.flixbangla.workers.dev npm run test:e2e`;
   - Admin → Payments shows the review queue, and admin login works;
   - the live code is scanned (`DEPLOYMENT.md` → *Scanning the deployed Worker*);
   - the migration list includes 0008.

## 7. Production deployment checklist

- [ ] Owner approval recorded
- [ ] Owner credential revocations done (section 4, items 1–6)
- [ ] Gateway sandbox round trips (success, failure, cancel, duplicate callback, refund) passed **on staging**
- [ ] Resend configured and a test email delivered
- [ ] Daily scheduler configured
- [ ] Custom domain decided (if launching on it: Supabase Auth URLs, `NEXT_PUBLIC_APP_URL`, gateway callbacks updated)
- [ ] Database backup taken
- [ ] Staging green on the release commit
- [ ] `npm run cf:build:clean` → secret scan clean
- [ ] Migration 8 applied, then the code deployed immediately (section 6)
- [ ] Post-deploy verification (section 6, step 8)
- [ ] Test data removed; live gateway credentials with `*_SANDBOX=false`; one real low-value payment per gateway, then refunded
- [ ] Legacy Supabase keys still disabled (`GET /v1/projects/<ref>/api-keys/legacy` → `enabled: false`)

## 8. Rollback procedure

**Current production (before the marketplace release):** the safe rollback target is `d7defa3b-497f-4c9c-9941-82ac89128ff2` itself. **Never roll back to `abc47ade-…` or `ded1fc23-…`.** They carry the old exposed secrets and only work if the legacy Supabase keys are re-enabled. Re-enabling them would revive the exposed service-role key, which gives full database access bypassing RLS (details: `docs/EMERGENCY_RELEASE.md` → Rollback).

**After the marketplace release, if it must be undone:**

1. **Code first:** `npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2`. Its secrets are the current rotated ones, so it works with the current keys.
2. **Then the database:** run `supabase/rollback/20261130000008_security_hardening.down.sql` (one transaction). It restores the previous functions and policies and **keeps** the `payment_reviews` rows as an audit trail. Then `delete from public._sourcehub_migrations where name = '20261130000008_security_hardening.sql';` and `notify pgrst, 'reload schema';`.
3. **Verify:** pages return 200, admin login works, customer review edits work, `wrangler deployments status` shows `d7defa3b`.
4. **Never** re-enable legacy Supabase keys as part of a rollback.
5. If data was damaged, restore from the backup taken in section 6, step 2.

Rollback of the migration was tested (`tests/db/upgrade-0008.test.ts`): data kept, old behaviour restored, re-apply works.
