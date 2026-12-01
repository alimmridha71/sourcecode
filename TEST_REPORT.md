# Test report

## Latest run — staging release completion (2026-12-01)

Supersedes everything below (kept as history).

| Check | Result (2026-12-01) |
| --- | --- |
| `tsc --noEmit`, `eslint .` | ✅ clean |
| `npm test` (unit + PGlite DB, 19 files) | ✅ **222 / 222** (final). New: Worker-layout guards, including the cron Worker's per-job calls and its job list matching the app's |
| `next build` | ✅ |
| Local e2e (`next start`), desktop + mobile + **tablet** (new) | ✅ **102 / 102** (final run: 99, then the 3 failures passed on re-run; they were `page.goto`/server-action timeouts over this machine's slow link to the Sydney database). Test fixes: CSP test 90 s budget; robots accepts staging rules; add-to-cart waits 15 s; checkout waits for its rendered state; the promo-popup test now really waits for the popup and clicks its × button (it used to pass without checking) |
| `npm run cf:build:staging` (guarded) | ✅ "environment separation verified; secret scan: clean". The first run **failed correctly**: stale production fetch-cache entries from an earlier build. The script now wipes `.next`/`.open-next` first. |
| Staging smoke | ✅ pages 200, CSP nonce, HSTS, noindex meta, robots `Disallow: /`, sitemap on the staging host only, `/account` + `/admin` → login, cron 401 without/with a wrong secret, Resend webhook 401 on a bad signature |
| Cron on staging (manual POST with the secret) | ✅ all 8 jobs `ok`; a second call in the same hour: all 8 `skipped` |
| e2e against the **deployed staging Worker** (3 viewports) | ✅ final, 1 worker, OpenNext's own entry: **101 / 102**. The 1 failure was `ECONNRESET` on this machine's connection; no 1102, no assertion failures. Earlier runs on the custom entries had 1102s. |
| Staging integration (`npm run test:staging`: payments, email, maintenance) | ✅ **16 / 16** (one email test hit a 10 s connection timeout to Supabase from this machine and passed on re-run). Payments use the real staging DB with simulated provider answers. Email: **real Resend** sends, dedupe verified in `email_logs`. Maintenance: real jobs on staging data, idempotent. |
| Staging UI journeys (`npm run test:staging:ui`, real R2) | ✅ **14 / 14** on the final version (1 skipped: an opt-in CPU probe). The login helper now retries only Cloudflare 1102 / error-boundary responses (max 3, each logged); a wrong password still fails at once. DB helper calls retry connection errors only. The review test sets up its own verified purchase. Covers: purchase → admin confirms → exactly one entitlement, signed download, a customer without a purchase gets no link, review moderation, admin features, zero CSP violations. Plus `admin-emails.spec.ts` on the final version: Admin → Emails shows the Resend setup warning and the cron run log (1 / 1). |
| Scheduled cron (real, unattended) | ✅ **05:17 UTC (11:17 BD)**: the old entry's trigger ran 4 hourly jobs `ok`, and the daily ones correctly skipped. Confirmed in `maintenance_runs` and the Worker log (outcome ok, 335 ms CPU). ✅ **06:17 UTC (12:17 BD)**: the new cron Worker's first run. It started the jobs through the Service Binding, but that single request was cut off in `retry_failed_emails`; this led to the one-request-per-job design. The cut-off job self-heals: a run left `running` for 30 minutes is retried as attempt 2. **Verified:** at 06:48 `retry_failed_emails` ran as attempt 2 → `ok`, so all four 06:00 hourly jobs are `ok`. The per-job route was then verified by hand (unknown job 400, no secret 401, completed jobs skipped, the missed `lead_webhooks` ran `ok`). |
| Test-data audit | The earlier fake-clock maintenance test had cancelled **11 staging test-account orders younger than 48 h**. All 11 were restored to pending. Only confirmed test-seeded rows were deleted: 2 orders, 2 leads, 27 fake-period run rows and 3 reminder logs. The test now acts on real time only, checks that no order younger than 48 h is cancelled, and cleans up after itself. No production data was touched. |
| Payment gateway sandboxes | ❌ **not run**: no SSLCommerz, bKash or Stripe sandbox credentials. 19 adapter tests are **MOCK** (labelled). |

**Performance finding (Worker entry):** every custom entry around OpenNext's handler raised per-request CPU on the Workers Free plan and caused Error 1102. Interleaved A/B tests on the same build:

| Worker entry | Sequential requests OK |
| --- | --- |
| Wrapper object `{ fetch: handler.fetch, scheduled }` | 11/15 and 8/12 |
| `scheduled` attached to OpenNext's handler | 27/30 |
| **OpenNext's own entry (final)** | **30/30**, then 15/15 after the final deploy |

**Final layout:**
- The app Worker runs `.open-next/worker.js` unchanged, with no Cron Trigger.
- The hourly trigger lives in a separate Worker, `sourcehub-cron-staging` (`workers/cron`). It has no public URL and calls the app through a Service Binding, **one request per job**.
- One request per job was needed because, when all 8 jobs ran in one request, the run at 06:17 was cut off during `retry_failed_emails` and `lead_webhooks` never ran. Per-job CPU measured afterwards: 8–32 ms.
- `tests/unit/worker-entry.test.ts` keeps this layout from regressing.

Error 1102 still occurs occasionally under sustained load: 1 of 637 requests in one window, and one page in a full e2e run. The account is on **Workers Free**, which limits CPU per request and allows only 5 Cron Triggers per account. 4 of those 5 are used by other projects' Workers. **Workers Paid** removes both limits (owner decision; nothing purchased).

New test files:
- `tests/unit/build-guards.test.ts` (12)
- `tests/unit/payment-adapters.mock.test.ts` (19, MOCK)
- `tests/unit/maintenance-runner.test.ts`
- `tests/unit/email.test.ts` (the signature tests are real code; the dedupe/retry block is MOCK)
- `tests/staging/email.staging.test.ts` (4, real Resend)
- `tests/staging/maintenance.staging.test.ts` (3, real staging DB; cleans up after itself)

## Latest run — staging verification (2026-11-30, later the same day)

Supersedes the numbers further below, which are kept as history. Details: `STAGING_REPORT.md`. Production state and release plan: `RELEASE_READINESS.md`.

| Check | Result |
| --- | --- |
| `npm run typecheck` / `npm run lint` | ✅ / ✅ |
| `npm test` | ✅ **168 / 168** (14 files: unit + DB incl. the migration upgrade/rollback test) |
| `npm run build` | ✅ |
| `npm run test:e2e` (local) | ✅ **68 / 68**, 0 skipped (strict CSP nonce test now passes) |
| e2e against the deployed staging Worker | ✅ **68 / 68** |
| `npm run test:staging` (payments, staging DB) | ✅ **8 / 8** |
| `npm run test:staging:ui` (real R2 + admin features via UI) | ✅ **13 / 13** |
| `npm run cf:build` | ✅ (after the remediation changes it runs the clean build and works on Windows; it showed EPERM before) · `cf:build:clean` / `cf:build:staging` ✅ no bundled variables, secret scan clean |
| Payment gateway sandboxes | ⛔ not run — no sandbox credentials |

---

## Earlier run (2026-11-30, security patch)


**Date:** 2026-11-30 · **Environment:** Windows 11, Node 24.20, Next.js 16.4.6 (Turbopack) · **Code:** security patch on top of commit `715bd15` (not yet committed or deployed when these ran)

All results below are from actual runs on this date. Older reports (87 Vitest / 44 e2e) are out of date.

| Check | Command | Result |
| --- | --- | --- |
| TypeScript (strict) | `npm run typecheck` | ✅ exit 0, 0 errors |
| ESLint | `npm run lint` | ✅ exit 0, 0 errors, 0 warnings |
| Unit + database tests | `npm test` | ✅ **155 / 155 passed** (13 files: 120 unit, 35 database) |
| End-to-end (Chromium desktop + Pixel 7 mobile) | `npm run test:e2e` | ✅ **66 passed, 2 skipped, 0 failed** (34 tests × 2 devices = 68). Run against `next start` locally, using the live Supabase project from `.env.local` (read-only checks) |
| Next.js production build | `npm run build` | ✅ exit 0, compiled successfully |
| Cloudflare Workers bundle | `npm run cf:build` | ❌ exit 1: `EPERM: operation not permitted, symlink` (Windows without Developer Mode) — environment limitation, not a code error |
| Cloudflare Workers bundle (Windows variant) | `npm run cf:build:win` | ✅ exit 0, "OpenNext build complete" |

The 2 skipped e2e runs are one `test.fixme` (desktop + mobile): **"Next.js scripts carry the CSP nonce"**. It documents a known limitation (see Content Security Policy below) and is intentionally not hidden.

The e2e run found two real bugs that were fixed before the final run:
- `/api/assistant` returned **500** instead of 400 for an empty message list (validation crashed). Fixed.
- The strict CSP nonce is not applied by Next.js (see below). Kept report-only; tracked by the fixme test.

## Unit tests (`tests/unit`, 120 tests in 12 files)

| File | Tests | What is verified |
| --- | --- | --- |
| `pricing.test.ts` | 11 | Subtotals; membership discount before coupon; percentage/fixed/capped coupons; product scope; tax; USD conversion; quantity clamping; invalid prices |
| `coupons.test.ts` | 13 | Every rejection reason and category/product/membership scopes |
| `entitlements.test.ts` | 13 | Download access decisions: purchase, limits, revoked/expired, membership eligibility and limits, suspension, archived products |
| `payments.test.ts` | 10 | Provider verification match (reference, currency, under/overpayment, float tolerance); Stripe webhook signature (valid, tampered, wrong secret, missing header) |
| `manual-payment.test.ts` | 7 | bKash/Nagad manual payment: number and TrxID normalisation, method availability, personal vs merchant |
| `validation.test.ts` | 16 | Checkout schema ignores client prices; password rules; `javascript:` URLs; upload extension/size/magic bytes; filename sanitising; licenses; open redirects; constant-time compare |
| `signed-token.test.ts` | 4 | HMAC download/upload tokens: round trip, tampering, wrong secret, expiry |
| **`r2-private.test.ts`** (new) | 7 | Private bucket rules with a mocked bucket: only `images/` is public; `products/` keys (also via `..` and encoded traversal) are refused by the image route without touching the bucket; downloads need a valid unexpired token; a token can't read `images/` or escape `products/`; files are served as `attachment` with `no-store` |
| **`rate-limit.test.ts`** (new) | 9 | **Failure simulation:** DB limiter returning an error, throwing, and hanging (3 s timeout). Login, registration, password reset, checkout, download and license activation do **not** fail open (local fallback at 50% of the normal limit); different customers keep separate allowances; non-sensitive operations fail open; window reset; per-call overrides |
| **`csp.test.ts`** (new) | 6 | Enforced policy (object-src none, frame-ancestors, base-uri, connect-src self); YouTube frames and payment/auth `form-action` hosts allowed; strict report-only policy uses nonce + `strict-dynamic`; dev-only relaxations; nonce randomness |
| `leads.test.ts` | 6 | Incomplete orders: phone normalisation, WhatsApp links, templates, stats in Bangladesh time, CSV formula-injection safety, webhook URL allow-list |
| `assistant.test.ts` | 18 | Chat assistant: English/Bangla/Banglish, language switching ("bangla dao"), price questions, never invents products; YouTube link parsing |

## Database tests (`tests/db/rls.test.ts`, 35 tests)

These run **all 8 real migrations and the seed** inside PGlite (Postgres compiled to WASM) with a stand-in for Supabase's `auth` schema and roles. Earlier coverage (signup roles, privilege escalation, catalogue RLS, orders, downloads, memberships, support, rate-limit function, lead conversion) is unchanged. New in this patch:

- **Reviews (audit item 2)**
  - customers can't write `status` / `is_demo` on insert (permission denied); reviews start as `pending`; no reviews in someone else's name
  - a verified customer can edit rating/title/body, and the edit goes back to moderation
  - **a verified customer cannot move their review to a product they never bought**, nor change `user_id`, `status`, `is_demo` or `admin_response`
  - the trigger still blocks locked fields even if a future grant mistake allowed them
  - purchase ownership is re-checked on every edit: after a refund the edit affects 0 rows
- **Payments (audit item 4)**
  - under-payment, over-payment and currency mismatch → `needs_review`, order stays pending, no entitlements, queued (duplicates counted, not duplicated)
  - **late payment for a cancelled order** → no access, queued once even if the callback repeats 3 times
  - duplicate callback for the same payment → `already_paid`; a **second, different payment** for a paid order → queued as `duplicate_payment`, one invoice only
  - the review queue is admin-only; the unchecked inner function can't be called even by `service_role`
- **Refunds (audit item 4)**
  - partial refunds add up; a refund larger than what remains is rejected (`refund_exceeds_remaining`); zero and sub-cent amounts are rejected; a fully refunded order can't be refunded again; a payment arriving for a refunded order is queued and access stays revoked

Concurrency note: PGlite runs a single connection, so true parallel refunds can't be simulated there. The functions take `SELECT … FOR UPDATE` row locks on the order and payment, which serialises concurrent requests in Postgres; the remaining-amount check runs under that lock.

## End-to-end tests (34 tests × desktop + mobile)

`tests/e2e/storefront.spec.ts` (22 tests): storefront rendering, catalogue/search/filters, structured data, cart with server prices, checkout never offers unconfigured gateways (now also accepts the "call me back" lead form), access control, CSRF on downloads, unsigned Stripe webhook → 400, cron without secret → 401, license API validation, forged `?status=paid` never shows success, no horizontal overflow, 404, security headers, robots.txt.

`tests/e2e/features.spec.ts` (12 tests, new — regression for the new modules):

| Feature | Checked |
| --- | --- |
| CSP | Enforced + report-only headers present; fresh nonce per request; enforced policy causes **no** console violations on `/products` and `/reviews`; report endpoint returns 204 |
| Chat assistant | Cross-site POST → 403; malformed → 400; Banglish question answered in Bangla with real product links; "bangla dao" switches language; Ask AI bubble opens the chat window |
| Checkout lead capture | Cross-site POST → 403; an empty cart never creates a lead |
| Incomplete orders dashboard, n8n webhook settings, payments queue, video management | `/admin/incomplete-orders`, `/admin/videos`, `/admin/payments` redirect anonymous users to login; the CSV export never returns data without an admin session |
| Video reviews | `/reviews` renders |
| Promo popup / offer bar | Popup can be closed and doesn't reappear immediately |
| Mobile bottom navigation | Visible on mobile, hidden on desktop |
| WhatsApp recovery button | Links to `wa.me` and sits above the Ask AI button |

## Not covered by automated tests (needs real credentials or a staging deploy)

- Live gateway round trips (SSLCommerz, bKash, Stripe sandbox): no gateway credentials are configured.
- Resend email delivery: `RESEND_API_KEY` not configured.
- Claude-powered assistant answers: `ANTHROPIC_API_KEY` not configured (catalogue mode is tested).
- n8n webhook delivery to a real endpoint (the "Send test lead" button exists; URL validation and payload are unit-tested).
- Logged-in admin journeys (approving reviews, resolving the payment review queue) in a browser.
- The security patch running on Cloudflare Workers: it has **not been deployed** (as instructed), and migration `20261130000008` is **not applied** to the live database.
