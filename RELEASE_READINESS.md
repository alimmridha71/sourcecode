# Release readiness — SourceHub

> **Status (2026-12-01): staging release complete; production NOT released.**
> Staging runs the complete marketplace: app Worker `b1805f05` (OpenNext's own entry) plus cron Worker `sourcehub-cron-staging`, migrations **1–9**, hourly maintenance, and real Resend email (Resend's test sender only).
> Production is unchanged: it still runs `d7defa3b` (app commit `715bd15`) with migrations 1–7.
> The production blockers are listed below. **The marketplace is not production-ready.**

_No secret values appear in this document. Status words: **Implemented** (code exists), **Automated tests passed**, **Mock tests passed** (provider answers simulated, clearly labelled), **Real sandbox tests passed**, **Live integrations verified**._

## 1. Where everything stands

| Area | Implemented | Automated tests | Mock tests | Real sandbox / staging tests | Live (production) |
| --- | --- | --- | --- | --- | --- |
| Storefront, cart, checkout, orders, invoices | ✅ | ✅ unit + DB + e2e (3 viewports) | — | ✅ against the deployed staging Worker | old version only |
| Downloads (private R2, signed links) | ✅ | ✅ | — | ✅ real staging bucket, through the UI | old version only |
| Licenses, memberships, reviews, support, wishlist | ✅ | ✅ | — | ✅ staging UI journeys | old version only |
| Admin dashboard (orders, payments review queue, products, coupons, CMS, leads, emails, audit log) | ✅ | ✅ | — | ✅ staging UI journeys | old version only |
| Manual bKash / Nagad (TrxID, admin confirms) | ✅ | ✅ | — | ✅ staging: purchase → confirm → exactly one entitlement | switched off (no number) |
| SSLCommerz | ✅ | ✅ | ✅ 19 adapter tests (MOCK) + 8 payment-flow tests (simulated provider answers) | ❌ **no sandbox credentials** | ❌ |
| bKash Tokenized Checkout | ✅ | ✅ | ✅ (MOCK) | ❌ **no sandbox credentials** | ❌ |
| Stripe Checkout + webhook | ✅ | ✅ | ✅ (MOCK) | ❌ **no test keys** | ❌ |
| Nagad merchant API | ❌ not built (manual Nagad + Nagad through SSLCommerz instead) | — | — | — | — |
| Email (Resend): 18 templates, retry ×3, exactly-once keys, delivery webhook | ✅ | ✅ | ✅ dedupe/retry (MOCK) | ✅ **real Resend sends** to Resend test inboxes from staging; dedupe verified in the staging DB | ❌ not configured |
| Scheduled maintenance (separate cron Worker, 8 jobs, one request per job, run log, retries, failure alert) | ✅ | ✅ runner + Worker-layout tests | — | ✅ on staging: unattended runs at 05:17 and 06:17 UTC recorded in `maintenance_runs`; jobs idempotent; per-job route verified | ❌ not deployed (needs a free cron slot or Workers Paid) |
| Environment separation + secret scanning of every build | ✅ | ✅ 12 guard tests | — | ✅ staging build verified clean (it caught and blocked a stale production cache) | ✅ CI |
| SEO (noindex outside production, canonical, sitemap) | ✅ | ✅ e2e | — | ✅ staging is noindex + robots disallow-all | old version only |
| Custom domain | config + guide only | — | — | — | ❌ none (owner decision) |

## 2. Current production state (unchanged on 2026-12-01)

| Item | State |
| --- | --- |
| URL | https://sourcehub.flixbangla.workers.dev (no custom domain) |
| Worker version | **`d7defa3b-497f-4c9c-9941-82ac89128ff2`**: app commit `715bd15`, clean build, rotated secrets |
| Database | `sourcecode` (Sydney): migrations **1–7**. **Migrations 8 and 9 NOT applied.** |
| Keys | Rotated publishable and secret keys; legacy keys disabled |
| Payments / Email / Cron | None configured; customers cannot pay online |

## 3. Current staging state

| Item | State |
| --- | --- |
| URL | https://sourcehub-staging.flixbangla.workers.dev (noindex) |
| Worker version | **`b1805f05-1a47-4463-9be1-813a1a79f46a`**: full marketplace, OpenNext's own entry, clean guarded build |
| Cron Worker | `sourcehub-cron-staging`, version `be3912b7-…`: `17 * * * *`, Service Binding to the app, no public URL, secret `CRON_SECRET` |
| Rollback point | `d909afec-e611-4fce-8f5b-c9e68fa56421` (previous code + email secrets); before that `9ae30fb7-…` |
| Database | `sourcecode-staging` (Singapore): migrations **1–9** |
| Worker secrets | 9 set: the 5 required, plus `RESEND_API_KEY`, `EMAIL_FROM` (Resend's `onboarding@resend.dev`), `ADMIN_NOTIFICATION_EMAIL` (`delivered@resend.dev`) and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`. No gateway credentials. |

## 4. Blockers before a production release

| # | Blocker | Type | What unblocks it |
| --- | --- | --- | --- |
| 1 | **Cloudflare Workers Free plan.** (a) CPU limit (Error 1102): rare with OpenNext's own entry (1 in 637 requests in one window), but it still occurs under sustained load, and production has the same exposure with real traffic. (b) Only 5 Cron Triggers per account and all are used (4 by other projects), so production maintenance cannot be scheduled. | Plan / owner decision | **Workers Paid** removes both. Re-run e2e in parallel afterwards. Nothing was purchased. |
| 2 | Gateway sandbox credentials missing: SSLCommerz store ID and password; bKash app key, app secret, username and password; Stripe test secret key and webhook secret | Credentials | Set them on staging (`wrangler secret put … --env staging`) and run the sandbox checklist in `docs/PAYMENT_SETUP.md` |
| 3 | No verified sending domain in Resend: only Resend's test sender works, so real customers cannot receive email | Owner decision (domain) | Add and verify a domain in Resend, then set `EMAIL_FROM` and `RESEND_WEBHOOK_SECRET` (`docs/DEPLOYMENT.md` → Email) |
| 4a | Earlier test damage on staging | Resolved | 11 staging test orders wrongly auto-cancelled by a fake-clock test were restored; the test was fixed and guarded |
| 4 | Migrations 8 and 9 not on production | Release step | Apply together with the code deploy (section 6) |
| 5 | GitHub: new commits are local only (the chat-pasted token is compromised and was not used) | Owner action | The owner pushes `main`; CI then runs automatically |
| 6 | Credential revocations (GitHub PAT, Supabase PAT, old Cloudflare/R2 keys) | Owner, already planned | Owner handles separately. These credentials are never used by builds or integrations. |
| 7 | CI deploy secret `CLOUDFLARE_API_TOKEN` and the variables per environment | Owner | Only needed for deploys from GitHub Actions; local deploys work |
| 8 | Test data (DEMO products and reviews, `WELCOME10`, test accounts) | Before launch | Remove in the admin dashboard |

## 5. Migrations awaiting production

| Migration | What | Rollback |
| --- | --- | --- |
| `20261130000008_security_hardening.sql` | Payment review queue, locked review columns, safer payment functions | `supabase/rollback/20261130000008_security_hardening.down.sql` |
| `20261201000009_email_and_maintenance.sql` | `email_logs` dedupe key and delivery fields; `maintenance_runs`; `purge_rate_limits()` | `supabase/rollback/20261201000009_email_and_maintenance.down.sql` |

Both are applied and tested on staging. The new code needs both, so apply them **first** and deploy the code **immediately** after.

## 6. Production release procedure (requires owner approval)

1. Clear blockers 1–3 and 5. Record rollback points: `npx wrangler deployments status` (expect `d7defa3b…`), and `select name from public._sourcehub_migrations`.
2. Back up the database (dashboard backup, or `supabase db dump`).
3. Final staging check on the exact commit: `npm run deploy:staging`, `npm run test:staging`, `npm run test:staging:ui`, and e2e against staging.
4. Set the new production Worker secrets: Resend, gateway live keys, `ADMIN_NOTIFICATION_EMAIL` (`npx wrangler secret put …`). Then run `npm run check:secrets:production`.
5. Clean build: `npm run cf:build:clean`. It must end with "environment separation verified; secret scan: clean".
6. Upload without going live: `node node_modules/@opennextjs/cloudflare/dist/cli/index.js upload`, and note the version ID.
7. Apply migrations 8 and 9: `npm run db:migrate` (needs `SUPABASE_DB_URL` or a **new** Supabase access token).
8. Deploy at once: `npx wrangler versions deploy <id>@100% -y`. Then deploy the cron Worker: set `CRON_SECRET` on it (`npx wrangler secret put CRON_SECRET -c workers/cron/wrangler.jsonc`) and run `npm run deploy:cron`. **The account must have a free Cron Trigger slot.** All 5 Free-plan slots are in use (4 by other projects), so this needs Workers Paid or a freed slot.
9. Verify:
   - pages return 200 and the CSP has a nonce;
   - production e2e passes;
   - Admin → Payments queue works;
   - one email is delivered;
   - the `maintenance_runs` table gets rows at :17;
   - the live bundle scan is clean.

## 7. Rollback

- **Code first:** `npx wrangler rollback d7defa3b-497f-4c9c-9941-82ac89128ff2` (production) or `npx wrangler rollback d909afec-e611-4fce-8f5b-c9e68fa56421 --env staging`. Rolling staging back to an older app version also needs `npx wrangler delete -c workers/cron/wrangler.jsonc --env staging` (otherwise the cron Worker keeps calling the route). **Never** roll production back to `abc47ade-…` or `ded1fc23-…` (old exposed secrets).
- **Then the database**, newest first: run `…0009….down.sql`, then `…0008….down.sql`. Delete each one's row from `_sourcehub_migrations`, then run `notify pgrst, 'reload schema';`.
- **Never** re-enable the legacy Supabase keys.
- Rollback of 0008 is tested (`tests/db/upgrade-0008.test.ts`). Rollback of 0009 only drops what 0009 added: the email columns, the `maintenance_runs` table and the function.
