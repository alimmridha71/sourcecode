# Release readiness — SourceHub

> **Status (2026-12-01): code complete and staging verified. Production NOT released; launch needs the owner steps in [`LAUNCH.md`](LAUNCH.md).**
> - **Staging:** app Worker `7155508e-3088-4ebf-9b9e-ec58a4c615cf` and cron Worker `4e4a2394-adcb-4efa-b7cd-c61a28e203eb` (both deployed 09:12 UTC), migrations **1–9**.
> - **Production:** unchanged, `d7defa3b-497f-4c9c-9941-82ac89128ff2` with migrations 1–7.
> - **Open blockers:** gateway sandbox credentials, a Resend sending domain, the Workers Free plan limits, and the owner pushing to GitHub (§4).

_No secret values appear in this document. Status words: **Implemented** · **Automated tests passed** · **Mock tests passed** (provider answers simulated, labelled MOCK) · **Real sandbox tests passed** · **Live (production) verified**._

## 1. Final verification results (2026-12-01)

| Check | Result | Evidence |
| --- | --- | --- |
| Typecheck, lint | **PASS** | clean |
| Unit + DB tests | **PASS** 240/240 | 20 files. Includes the production migration path test, Worker-layout guards and assistant regressions |
| CI-equivalent run on a clean checkout (no `.env` files) of the exact commit | **PASS** | `npm ci` → typecheck → lint → test (240/240) → build → e2e (78 passed, 24 skipped: they need a database, same as on GitHub) → guarded Cloudflare build (secret scan clean). It found and fixed a flaky signed-token test (failed 1 run in 64). |
| GitHub Actions (remote) | **PASS on `a0bcc0e`**, the last pushed commit | The newer local commits (everything after `a0bcc0e`) are not pushed (the pasted GitHub token is compromised and was not used), so remote CI has not run on them |
| Staging e2e (deployed Worker, desktop + mobile + tablet, 1 worker) | **PASS** 102/102 | No errors |
| Staging integration (`npm run test:staging`) | **PASS** 17 passed, 7 **skipped** | The skips are the gateway sandbox tests (no credentials). Real Resend sends, maintenance jobs on real data, payment flow with simulated provider answers |
| Staging UI journeys (real R2, admin) | **PASS** 14/14 | Purchase → admin confirm → exactly one entitlement → signed download; a non-buyer gets no link; review moderation; admin pages with zero CSP violations |
| Staging security checks | **PASS** 33/33 | See below |
| Secret scan of the **live** staging Workers | **PASS** | App bundle 43.2 MB and cron bundle 5,989 bytes downloaded from Cloudflare and scanned against 13 known secret values: none found |
| Production migration path 1–7 → 0008 → 0009 | **PASS** (simulated on PGlite) | `tests/db/upgrade-0008-0009.test.ts`: existing rows unchanged, new constraints/RLS/grants work, rollback newest-first without data loss, re-apply. Not run on production. |
| `db-apply` production guard | **PASS** | Production is refused without `--confirm-production=<ref>` (also with `--seed`, and with a wrong ref); unknown databases are refused; the staging `--dry-run` was read-only and reported 9/9 applied |
| Cron (see §2) | **PASS**, with one missed tick (cause **INCONCLUSIVE**) | |
| Payment gateway sandboxes | **NOT RUN** | No credentials anywhere |
| Real customer email | **NOT POSSIBLE YET** | No verified domain in Resend |

**Security checks:**
- **Headers:** nonce CSP, frame protection, HSTS, nosniff, Referrer-Policy, no `X-Powered-By`.
- **Login walls:** `/admin`, `/admin/orders`, `/account` and `/account/downloads` all redirect to login.
- **Protected endpoints:**
  - cron without a secret and with a wrong secret → 401;
  - forged Resend webhook signature → 401; forged Stripe webhook signature → rejected;
  - downloads without a session → refused; forged file token → rejected;
  - admin upload without a session → rejected;
  - assistant called from another origin → 403.
- **Anonymous (public) key:**
  - it reads 0 rows, or is refused, on 12 private tables: orders, payments, profiles, entitlements, licenses, email_logs, maintenance_runs, payment_reviews, checkout_leads, audit_logs, the migration log and rate_limits;
  - it sees no unpublished products and cannot call `purge_rate_limits`;
  - a forged legacy JWT key → 401.

## 2. Cron verification — PASS, one missed tick INCONCLUSIVE

**Configuration (inspected):**
- `workers/cron/wrangler.jsonc` → `sourcehub-cron-staging`, trigger `17 * * * *`. Cloudflare crons run in **UTC**, so this is every hour at :17 UTC (11:17, 12:17… Bangladesh time).
- No public URL. Service Binding `APP` → `sourcehub-staging`. Secret `CRON_SECRET` is set.
- The app Worker has no trigger of its own; Cloudflare's schedules API shows `[]` for both app Workers.
- The handler posts to `/api/cron/maintenance?job=<name>` with the secret, once per job, for 8 jobs in sequence, and logs one summary line.

**Evidence of unattended scheduled runs** (rows in `maintenance_runs`, created at :17 with no manual calls in those hours):

| Hour (UTC) | Result |
| --- | --- |
| 05:17 | 4/4 hourly jobs `ok` (old trigger on the app Worker) |
| 06:17 | First run of the cron Worker. Single request, cut off in `retry_failed_emails`, which then recovered as attempt 2. This led to the one-request-per-job design. |
| **07:17** | **4/4 `ok`, attempt 1** (current per-job design) |
| **08:17** | **4/4 `ok`, attempt 1** |
| 09:17 | **No rows: the tick did not run.** |

Daily jobs ran once at 03:57, and every later call correctly skipped them.

**Manual scheduled-event test** with Wrangler's supported method (`wrangler dev --remote --test-scheduled` on the cron Worker, real Service Binding to staging, `GET /__scheduled?cron=17+*+*+*+*`) at 09:45 UTC:
- **Run 1:** `expire_access`, `cancel_stale_orders` and `retry_failed_emails` → `ok`. `lead_webhooks` was skipped (a manual route call had already done it at 09:34), and the daily jobs were skipped.
- **Run 2:** all 8 `skipped` — **idempotent**.
- The database agrees: 28 rows today, 28 unique (job, period) pairs, nothing stuck, nothing failed.

**Cloudflare invocation history vs the app's records:**
- GraphQL `workersInvocationsScheduled` lists only the 06:17 invocation, although the database proves 07:17 and 08:17 ran. The history is incomplete and **cannot confirm or rule out** a tick.
- The Workers observability API refused this login (403).

**The 09:17 miss:** the cron Worker was redeployed at 09:12:05, 5 minutes before that tick. Cloudflare documents that schedule changes can take several minutes to propagate, which is the **probable** cause. It is **not proven**, so it is marked INCONCLUSIVE.

**Owner check:** the `maintenance_runs` rows for `2026-12-01T10` (and later hours) show whether unattended ticks resumed. Admin → Emails → *Scheduled maintenance* shows the same list.

## 2a. Status by feature

| Area | Implemented | Automated tests | Mock tests | Real sandbox / staging | Live (production) |
| --- | --- | --- | --- | --- | --- |
| Storefront, cart, checkout, orders, invoices | ✅ | ✅ | — | ✅ | old version only |
| Downloads (private R2, signed links) | ✅ | ✅ | — | ✅ real staging bucket | old version only |
| Licenses, memberships, reviews, support, wishlist, admin | ✅ | ✅ | — | ✅ | old version only |
| Manual bKash / Nagad (TrxID, admin confirms) | ✅ | ✅ | — | ✅ | off (no number set) |
| SSLCommerz / bKash Tokenized / Stripe | ✅ | ✅ | ✅ 19 adapter tests (MOCK) | ❌ **not run: no credentials** (suite ready, reports SKIPPED) | ❌ |
| Nagad merchant API | ❌ not built (Nagad via SSLCommerz or manual) | — | — | — | — |
| Email (Resend): templates, retry, exactly-once, delivery webhook | ✅ | ✅ | ✅ (MOCK) | ✅ real sends to Resend **test inboxes** only | ❌ |
| Maintenance cron (staging: separate cron Worker; production: GitHub Actions hourly scheduler, no cron slot needed) | ✅ | ✅ | — | ✅ §2 | ❌ off until the owner sets `PRODUCTION_CRON_SECRET` |
| Shopping assistant (catalogue, categories, prices; Bangla/Banglish/English) | ✅ | ✅ 28 tests | — | ✅ live staging catalogue | old version only |
| Environment separation + secret scanning | ✅ | ✅ | — | ✅ | ✅ |

## 3. Current state

| | Production | Staging |
| --- | --- | --- |
| Workers | `sourcehub` → `d7defa3b` | `sourcehub-staging` → `7155508e`; `sourcehub-cron-staging` → `4e4a2394` |
| Database | migrations 1–7 | migrations 1–9 |
| Worker secrets | 5 required | 9 (5 required + Resend key, sender, admin address, Google flag) + `CRON_SECRET` on the cron Worker |
| Gateways / email / cron | none | no gateways; Resend test sender; cron active |

## 4. Blockers before a production release

| # | Blocker | Owner action required |
| --- | --- | --- |
| 1 | **Payment sandbox credentials** (none exist) | Create sandbox accounts and provide, as **staging** Worker secrets and in `.env.staging`: **SSLCommerz** `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`. **bKash** `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`. **Stripe** `STRIPE_SECRET_KEY` (`sk_test_…`), plus `STRIPE_WEBHOOK_SECRET` from a test-mode webhook pointing at `…/api/payments/stripe/webhook`. Then follow `docs/PAYMENT_SETUP.md` → *Sandbox checklist*. Live keys come later, for production only. |
| 2 | **Resend sending domain** (account has 0 domains) | Add and verify a domain in Resend (SPF/DKIM DNS records), then set `EMAIL_FROM` (e.g. `SourceHub <orders@yourdomain>`). Create a Resend webhook → `RESEND_WEBHOOK_SECRET`. Point Supabase Auth SMTP at Resend. **Rotate the Resend API key that was pasted in chat** and set the new one with `wrangler secret put RESEND_API_KEY`. See `docs/DEPLOYMENT.md` §5b. |
| 3 | **Cloudflare Workers Free plan — launch-critical** | Pages use 20–420 ms of CPU against the Free limit of 10 ms. A single short `launch:verify` run on staging needed 9 retries for Error 1102/503 pages. **Upgrade to Workers Paid.** (Production maintenance no longer needs a Cron Trigger slot: `.github/workflows/maintenance.yml`.) |
| 4 | **GitHub push** | Push `main` (all commits after `a0bcc0e`) with your own credentials, then confirm the Actions run is green |
| 5 | **Production migrations 8 + 9** | Follow `docs/PRODUCTION_MIGRATION.md`: `--dry-run` first, backup, then apply with `--confirm-production`, then deploy at once. Needs the production DB connection string in the shell only. |
| 6 | Credential revocations (GitHub PAT, Supabase PAT, old Cloudflare/R2 keys) | Already planned by the owner. These credentials are not used by any build or integration. |
| 7 | CI deploy secret `CLOUDFLARE_API_TOKEN` + per-environment variables | Only for deploys from GitHub Actions |
| 8 | Demo/test data. **Every current product is a DEMO product.** | Add real products, then run `npm run launch:cleanup` (dry run first). It refuses to empty the store and refuses if a real customer used a demo product. Tested in `tests/db/launch-cleanup.test.ts`. |

## 5. Production release procedure (owner approval required)

1. Clear blockers 1–4.
2. Run the final staging check on the exact commit: `npm run deploy:staging`, `npm run test:staging`, `npm run test:staging:ui`, and e2e against staging.
3. Set the production Worker secrets: Resend, live gateway keys, `ADMIN_NOTIFICATION_EMAIL`. Then run `npm run check:secrets:production`.
4. Run the clean build: `npm run cf:build:clean` must report "environment separation verified; secret scan: clean".
5. Migrate and deploy exactly as in `docs/PRODUCTION_MIGRATION.md`:
   - `--dry-run`;
   - backup;
   - upload;
   - `db-apply --confirm-production=hummczdommcrusxbleog`;
   - `wrangler versions deploy <id>@100%`;
   - enable the GitHub maintenance scheduler (`LAUNCH.md` step B10).
6. Verify:
   - pages return 200 with a nonce CSP;
   - production e2e passes;
   - the admin payment queue works;
   - one email is delivered;
   - `maintenance_runs` rows appear at :17;
   - the live bundle scan is clean.

## 6. Rollback

- **Code first:**
  - production: `npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2` (**never** `abc47ade` or `ded1fc23`, which carry the old exposed secrets);
  - staging: roll back to the previous version and, if needed, `npx wrangler delete -c workers/cron/wrangler.jsonc --env staging`.
- **Then the database**, newest first: the `0009` down script, then the `0008` down script, as in `docs/PRODUCTION_MIGRATION.md`.
- **Never** re-enable the legacy Supabase keys.
