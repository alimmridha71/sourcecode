# Staging release verification — SourceHub

_Last reconciled: 2026-11-30. Every result below comes from an actual run; anything not run is listed as not run._

## Current status

| | Staging | Production |
| --- | --- | --- |
| Worker | `sourcehub-staging`, version `9ae30fb7-f898-4aa4-9064-1756aad8fc14` (marketplace patch) | `sourcehub`, version `d7defa3b-497f-4c9c-9941-82ac89128ff2` (app commit `715bd15`, clean build). **Emergency release completed 2026-11-30.** |
| Database | `sourcecode-staging` (Singapore): migrations **1–8** | `sourcecode` (Sydney): migrations **1–7**. **Migration 8 NOT applied.** |
| Supabase legacy keys | Disabled (rotated keys in use) | Disabled; the exposed service-role key is **revoked** |
| Marketplace security patch | Deployed and tested | **NOT deployed** |
| Payment gateway sandboxes | **Not tested** (no credentials) | Not configured |
| Email (Resend), custom domain, daily scheduler | Not configured | Not configured |

The marketplace is **not production-ready**. Release plan: `RELEASE_READINESS.md`.

---

## Original staging verification run (2026-11-30)

The sections below record that run. Where something changed afterwards, it says so.

## Staging environment (created and in use)

| Part | Staging | Production (at the time of this run) |
| --- | --- | --- |
| Supabase | `sourcecode-staging` (ref `irgwjoegfbrkjaulldsu`, **Singapore**, free plan). All 8 migrations + seed applied. Separate Auth users. | `sourcecode` (Sydney), migrations 1–7 |
| R2 bucket | `sourcecode-staging` — private: r2.dev **disabled**, **no** custom domain (verified with wrangler) | `sourcecode` |
| Worker | `sourcehub-staging` → https://sourcehub-staging.flixbangla.workers.dev | `sourcehub` |
| Secrets | Separate values (`--env staging`): staging Supabase keys, own `FILE_URL_SECRET` and `CRON_SECRET` (all rotated again later the same day) | separate production values |
| Rate limiter | Cloudflare `EDGE_LIMITER` namespace 2002 | namespace 2001 (in config; ships with the marketplace release — not in production yet) |
| Test accounts | `staging.admin@…`, `staging.customer@…`, `staging.other@…` (`@sourcehub.test`), passwords only in git-ignored `.env.staging` | — |
| Payment sandbox | **Not configured — no sandbox credentials** | — |
| Email | **Not configured — no Resend key** (staging uses Supabase's default auth mailer only) | — |
| Custom domain | **Not set — there is no domain on this Cloudflare account** (workers.dev used) | — |
| Data | Seed/DEMO data and staging test accounts only; **no production customer data** copied | — |

Settings changed **on staging only** for testing: manual bKash method enabled with the dummy number `01700000000`, download link lifetime 30 s, WhatsApp contact `8801700000000`.

How to repeat: `npm run deploy:staging`, `npm run test:staging`, and (with `npx wrangler dev --env staging --port 8787` running) `npm run test:staging:ui`.

## 1. SQL migration review (`20261130000008_security_hardening.sql`)

Reviewed the SQL itself. Findings, all fixed:

| # | Finding | Fix |
| --- | --- | --- |
| 1 | A customer could insert a review with any `reviewer_name` (e.g. "SourceHub Official") | Trigger sets the name from the customer's own profile on insert |
| 2 | Review `title` had no length limit | Trigger rejects titles over 200 characters |
| 3 | **App code**: `finalizePayment()` returned "already paid" for *any* callback on a paid order, so a customer's **second, different payment never reached the review queue** in real callbacks (the DB function was correct, but the app skipped it) | Only the *same* payment short-circuits; a different payment goes to `mark_order_paid()` → queued as `duplicate_payment` (verified on staging) |
| 4 | Migration was not re-runnable after a rollback | `if not exists` / `drop … if exists` where needed |
| 5 | No rollback | Added `supabase/rollback/20261130000008_security_hardening.down.sql` (restores the exact old functions/policies; keeps `payment_reviews` rows as an audit trail) |
| — | Rate-limit timeout timer was never cleared (minor) | Cleared |

Checked and found correct: RLS on `payment_reviews` (admin read only, no browser writes), column grants on `reviews`, `security definer` + fixed `search_path` on every new function, `revoke` from `public/anon/authenticated`, the renamed inner function not callable even by `service_role`, row locks (`for update`) on order and payment, foreign keys (`on delete set null` keeps queue history), check constraints.

## 2. Migration compatibility

- **Production schema (read-only check, nothing changed):** PostgreSQL 17.12; exactly migrations 1–7 + seed recorded; every function/policy/trigger 0008 replaces exists with the expected signature; `payment_reviews` does not exist yet. Production data: 0 orders, 5 DEMO reviews, 1 entitlement (test admin grant), 2 profiles (test accounts) — no real customers.
- **Upgrade test** (`tests/db/upgrade-0008.test.ts`, 8 tests, PGlite with the real migrations): built the pre-0008 schema, created existing paid / partially refunded / pending / cancelled orders and an approved customer review with the OLD functions, applied 0008:
  - every existing order, payment, entitlement, license, invoice, review, profile, role and product counter is **byte-identical** before and after ✅
  - existing customers still see their data; approved reviews stay public ✅
  - an old pending order can be paid once (entitlement exactly once); an old cancelled order's late payment is held ✅
  - a partial refund made before the upgrade continues correctly ✅
  - an old approved review can be edited (→ pending) but not moved to another product ✅
  - a brand-new buy → pay → review journey works ✅
  - **rollback** restores the old behaviour with no data loss; **re-applying** 0008 works ✅
- **Real Postgres:** 0008 applied cleanly to the staging project (Supabase, Postgres 17).

## 3. R2 positive and negative tests (real staging bucket, through the UI)

`tests/staging/r2-journey.spec.ts` — the staging Worker bundle running in `wrangler dev` with the **remote** `sourcecode-staging` bucket and the staging database, driven by Playwright through the real admin and customer UI. **9 / 9 passed.**

| Test | Result |
| --- | --- |
| Admin uploads a source ZIP → stored under `products/` | ✅ |
| Admin uploads a PNG thumbnail → served publicly by `/api/assets/images/…` as `image/png` | ✅ |
| Private file direct access: `/api/assets/products/…` → 404, traversal → 404, download without token → 403, R2 S3 endpoint without credentials → 4xx | ✅ |
| Customer **without** a purchase → no download link | ✅ |
| Customer buys (manual bKash + TrxID), admin confirms → **exactly one** entitlement | ✅ |
| **Authorized download returns the exact uploaded bytes** (`attachment`, `no-store`) | ✅ |
| Signed URL rejected after expiry (TTL 30 s, retried after 35 s → 403) | ✅ |
| File replacement → customer receives the new bytes | ✅ |
| Version-specific download: current = v2 bytes, `versionId=v1` = v1 bytes | ✅ |

## 4. Payment results

**Gateway sandboxes (SSLCommerz, bKash, Stripe): NOT TESTED** — no sandbox credentials exist for this project. No gateway round trip has ever been run.

What *was* tested on staging (`tests/staging/payments.staging.test.ts`, **8 / 8 passed**): the real `finalizePayment()` code and the real staging Postgres functions, with only the provider's verification answer simulated (the same `VerifiedPayment` object the gateway adapters produce). Concurrency used separate HTTP connections to Supabase.

| Case | Result |
| --- | --- |
| Successful payment → paid, 1 entitlement, 1 invoice | ✅ |
| Duplicate callback (same event, and IPN + redirect) → `already_paid`, nothing new | ✅ |
| **5 concurrent callbacks** for one payment → 1 `paid`, 4 `already_paid`, exactly 1 entitlement/invoice | ✅ |
| Failed payment → order `failed`, no entitlement | ✅ |
| Late payment for a cancelled order → `needs_review`, order stays cancelled, no entitlement, queued | ✅ |
| Amount mismatch / currency mismatch → rejected, queued, no entitlement | ✅ |
| Second, different payment for a paid order → `duplicate_payment` queued (after the fix above) | ✅ |
| Partial refund → `partially_refunded`, access kept; **two concurrent refunds** of 1000 with 1500 left → exactly one succeeds; final refund → `refunded`, access revoked | ✅ |
| `mark_order_paid_unchecked` not callable via the API even with the service key | ✅ |

Plus the manual bKash flow end-to-end through the UI on staging (section 3) and an admin closing a review-queue item through the UI (section 7).

## 5. CSP assessment

**Root cause of the missing nonce found and fixed.** Next.js 16 copies the headers a proxy sets on its *response* back onto the *request* it renders (`next/dist/server/lib/router-utils/resolve-routes.js`). The proxy's enforced CSP (without a nonce) overwrote the nonce-carrying request header, so Next.js rendered `nonce: undefined`. Proved by experiment: with the proxy removed, Next.js applied a nonce to all 17 scripts.

Now: **one enforced, strict CSP** with the same per-request nonce on request and response:
`script-src 'self' 'nonce-…' 'strict-dynamic'` — **no `'unsafe-inline'`, no `'unsafe-eval'` for scripts** (dev only). This is possible because every HTML page is rendered per request (the only static routes are `robots.txt` and `sitemap.xml`).

Verified: Next.js scripts carry the nonce; `/`, `/products`, `/reviews`, `/membership`, `/cart`, `/login` and the admin pages (reviews, videos, incomplete orders, payments, product edit, order detail) run and hydrate with **zero CSP violations** (local e2e, staging e2e, staging admin UI tests). YouTube embeds, payment/OAuth `form-action` hosts and admin-entered `https:` images are allowed.

Remaining: `style-src 'unsafe-inline'` (React `style={{}}` attributes can't carry a nonce — low risk). **Production does not have this CSP yet**: it runs app version `715bd15`, which predates it. The CSP ships with the marketplace release.

## 6. Rate limiting assessment

Tested on the **deployed staging Worker** (real Cloudflare, many isolates), license-activation API (limit 60/h per IP):

| Scenario | Allowed of requests sent |
| --- | --- |
| Healthy, 90 concurrent | **60** (exact — the shared DB limiter holds across Worker instances) |
| Simulated DB-limiter outage (EXECUTE revoked on staging), **before** the fix | **110 of 110** — the per-isolate fallback was useless because requests land on many fresh isolates |
| Same outage **after** adding the Cloudflare `EDGE_LIMITER` binding | **29 of 90** concurrent, then **0 of 30** sequential |

Fix: when the DB limiter fails, sensitive operations must pass Cloudflare's rate limiter (shared across instances, 10/min per key) **and** the local limiter. Note: in a full Supabase outage login/checkout/download/license fail anyway (they need the database); the gap mattered when only the limiter failed. Unit tests: 12 (incl. "every request on a new isolate").

The real login limit also triggered during testing ("Too many attempts. Please wait a few minutes.") — expected behaviour.

## 7. Regression results

| Command / suite | Result |
| --- | --- |
| `npm run typecheck` | ✅ exit 0 |
| `npm run lint` | ✅ exit 0, 0 problems |
| `npm test` (unit + DB) | ✅ **168 / 168** (14 files) |
| `npm run build` | ✅ |
| `npm run test:e2e` (local `next start`; reads the production catalogue read-only) | ✅ **68 / 68** (0 skipped — the old CSP `fixme` now passes) |
| e2e against the **deployed staging Worker** | ✅ **68 / 68** (WhatsApp test needed a staging number; set, then passed) |
| `npm run test:staging` (payments on staging DB) | ✅ **8 / 8** |
| `npm run test:staging:ui` (R2 journey + admin features, real UI) | ✅ **13 / 13** (9 R2 + 4 admin) |
| `npm run cf:build` | ❌ at the time: `EPERM` symlink on Windows. **Fixed later:** `cf:build` now runs the clean build and works on Windows ✅ |
| `npm run cf:build:staging` / `cf:build:clean` (new) | ✅ "OpenNext build complete", bundle contains no variables |

New features on staging: Incomplete Orders Tracker ✅ (converted leads, stats page) · Checkout Lead Capture ✅ (every test checkout created a lead that converted when paid) · WhatsApp Recovery ✅ (`wa.me/8801711111111` with the Bangla template) · n8n webhook ⚠️ (settings path tested — "Send test lead" asks for a URL; **no real webhook delivery tested**, no endpoint) · Ask AI ✅ (catalogue mode, Banglish; Claude mode not tested — no key) · Video management ✅ · Review management ✅ · Promo popup ✅ · Offer bar ✅ · Mobile navigation ✅.

## 8. Staging deployment readiness

**Staging is deployed and working** for everything that doesn't need external credentials. Before it can serve as a full release rehearsal it still needs gateway sandbox keys, an email provider and (optionally) a custom domain — see blockers.

**Production readiness of this patch:** code-ready and tested on staging; **not deployed**. Release procedure and checklist: `RELEASE_READINESS.md`.

## 9. Remaining blockers (current)

1. **Payment sandboxes:** SSLCommerz sandbox store ID/password, bKash tokenized sandbox credentials, Stripe test keys + webhook secret. No gateway round trip has been verified.
2. **Email:** Resend API key and a verified sending domain, for staging and production.
3. **Custom domains:** none on the Cloudflare account; both environments use workers.dev.
4. **n8n:** a webhook URL to test real delivery.
5. **Daily maintenance scheduler:** not configured.
6. **CI deploy token:** GitHub secret `CLOUDFLARE_API_TOKEN` (and the `NEXT_PUBLIC_*` repository variables) missing.
7. **Owner-only credential revocations:** GitHub token, Supabase personal access token, Cloudflare API tokens, R2 access keys, Supabase account password + 2FA, `credential.md`.
8. **Owner approval** for the marketplace release (migration 8 + new code), per `RELEASE_READINESS.md`.

Resolved since the first version of this report: the patch is committed and pushed (`be05e01`); `npm run cf:build` works on Windows; the production bundle no longer contains secrets (emergency release).

---

## Secret exposure remediation (2026-11-30, later)

### Credential rotation rehearsed on staging

| Step | Result |
| --- | --- |
| New staging keys created: publishable `rotated_2026_11_30_pub`, secret `rotated_2026_11_30_srv` | ✅ |
| New staging `FILE_URL_SECRET`, `CRON_SECRET` | ✅ |
| Clean build → `opennextjs-cloudflare upload` (not live) → `wrangler versions secret bulk` → `wrangler versions deploy @100%` | ✅ live version `9ae30fb7-f898-4aa4-9064-1756aad8fc14` (previous version `be6e5a4e-…` has the old staging keys — don't roll back to it) |
| Deployed staging code scanned | ✅ no secrets found |
| Legacy API keys **disabled** on staging | ✅ old service-role key → **401** after ~2–3 min, also when sent as a `Bearer` JWT next to the publishable key |
| Staging after rotation: payments | ✅ 8 / 8 |
| Staging after rotation: e2e against the deployed Worker | ✅ 68 / 68 (twice) |
| Staging after rotation: UI journeys (real R2) | ✅ 13 / 13 |

### Latest regression (after the remediation changes)

| Command | Result |
| --- | --- |
| `npm run typecheck` | ✅ exit 0 |
| `npm run lint` | ✅ exit 0 |
| `npm test` | ✅ 168 / 168 |
| `npm run cf:build:clean` | ✅ no bundled variables, secret scan clean |
| `npm run cf:build:staging` | ✅ no bundled variables, secret scan clean |
| `npm run build` | ✅ |
| `npm run test:e2e` | ✅ 68 / 68 |
| `npm run cf:build` (now the clean build, works on Windows) | ✅ |
| e2e against the deployed staging Worker | ✅ 68 / 68 |

### Production emergency release — completed 2026-11-30

With the owner's approval: production now runs version `d7defa3b` (app commit `715bd15`, unchanged features, clean build, live code scanned: no secrets) with rotated keys and secrets. The legacy Supabase keys are disabled and verified rejected. Production test-account passwords were rotated before the release. The owner then logged in to the live admin dashboard. Details and rollback consequences: `docs/EMERGENCY_RELEASE.md`.
