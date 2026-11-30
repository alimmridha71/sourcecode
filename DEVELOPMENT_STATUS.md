# Development status — SourceHub

_Last updated: 2026-11-30 (secret exposure remediation — see `docs/SECURITY_CHECKLIST.md` → Secret exposure incident, and `docs/EMERGENCY_RELEASE.md`)_

> **Security incident: production secrets resolved 2026-11-30.** The emergency release redeployed the same app version (`715bd15`) without bundled secrets (live version `d7defa3b…`, scanned clean), switched to rotated keys and secrets, and disabled the exposed legacy Supabase keys. Still open: the owner-only revocations (GitHub, Supabase personal token, Cloudflare tokens, R2 keys, account passwords).

**Overall:** the application is implemented. Latest verification (2026-11-30): typecheck, lint, 168/168 unit+DB tests, 68/68 e2e locally and 68/68 against the deployed **staging** Worker, 8/8 payment tests and 13/13 UI journeys (real R2) on staging, Next.js build and the clean Cloudflare builds. See `STAGING_REPORT.md` and `TEST_REPORT.md`.

**It is not production-ready.** No payment gateway, email (Resend) or AI credentials are configured. The latest security patch is **not deployed** and its migration is **not applied** to the live database.

## Code vs. live — what is actually verified

| Item | In code | Live / real service |
| --- | --- | --- |
| Staging | ✅ | ✅ **Deployed** at `https://sourcehub-staging.flixbangla.workers.dev` with its own Supabase project (`irgwjoegfbrkjaulldsu`, Singapore, all 8 migrations), private bucket `sourcecode-staging` and secrets. |
| Website on Cloudflare Workers | ✅ | ✅ `https://sourcehub.flixbangla.workers.dev` runs the app from commit `715bd15`, rebuilt cleanly with rotated secrets (version `d7defa3b…`, 2026-11-30). The marketplace security patch and migration 8 are **not** in production. |
| Supabase database | ✅ 8 migrations | ✅ Project `sourcecode` (ref `hummczdommcrusxbleog`, Sydney). Migrations **1–7 applied**; **migration 8 (`20261130000008_security_hardening.sql`) NOT applied**. Seed applied. |
| Cloudflare R2 | ✅ binding `FILES` → bucket `sourcecode` | ✅ Real connection test 2026-11-30 (`wrangler r2 bucket info`): reachable, 2 objects. r2.dev public access **disabled**, **no** custom domain. Live checks: image route refuses `products/…` (404), download without token → 403. Admin upload and customer download worked on Workers (2026-11-29). R2 S3 API keys: **not working / not used**. |
| GitHub | ✅ | ✅ Repo `alimmridha71/sourcecode`, last pushed commit `715bd15`. The security patch is **not committed or pushed** yet. CI "verify" job passes; the CI deploy job fails (no `CLOUDFLARE_API_TOKEN` secret). |
| Payments (SSLCommerz, bKash, Stripe) | ✅ adapters + verification + review queue | ❌ No credentials. Never run against a sandbox. |
| Manual bKash/Nagad (Send Money + TrxID) | ✅ | ⚠️ Turned off until a bKash/Nagad number is entered in Admin → Settings. |
| Email (Resend) | ✅ 14 templates | ❌ `RESEND_API_KEY` not set — no emails are sent. |
| AI chat assistant | ✅ Claude + catalogue fallback | ⚠️ Catalogue mode live (English/Bangla/Banglish). `ANTHROPIC_API_KEY` not set. |
| Incomplete orders tracker | ✅ | ✅ Lead capture, admin page, WhatsApp link and CSV checked live 2026-11-29. n8n webhook: no URL configured, not tested against a real endpoint. |
| Daily maintenance cron | ✅ `/api/cron/maintenance` | ❌ No scheduler configured. |

**Test data to remove before going live:** accounts `customer.test@sourcehub.test` and `admin.test@sourcehub.test`; coupon `WELCOME10`; an `admin_grant` access on Nova; test ZIPs on Nova and SEO Booster; 12 DEMO products and DEMO reviews.

**Latency:** the Supabase project is in Sydney. A Singapore project would be faster for Bangladesh.

## Security patch (2026-11-30) — static audit follow-up

| # | Audit item | What changed | Verified by |
| --- | --- | --- | --- |
| 1 | R2 public access | Checked live: the audit's "public r2.dev access" is **not** the current state (disabled, no custom domain). Key policy centralised (`asset-policy.ts`); download route also rejects path traversal. Migration plan documented in `docs/DEPLOYMENT.md`. | `r2-private.test.ts` (7), live wrangler + HTTP checks |
| 2 | `reviews_update_own` | Column grants (customers update only rating/title/body); policy re-checks ownership + active purchase; trigger rejects ownership/moderation/demo field changes; edits go back to moderation. | 6 DB tests, incl. "cannot move a review to an unpurchased product" |
| 3 | Rate limiting fails open | Sensitive operations (login, register, password reset, checkout, download, license) use a local fallback at 50% of the limit when the DB limiter errors, throws or hangs (3 s timeout). Others still fail open. | `rate-limit.test.ts` (9) |
| 4 | Payment edge cases | `mark_order_paid` now queues late payments (cancelled/refunded orders), second payments, amount and currency mismatches in `payment_reviews` and grants nothing. Duplicate callbacks stay idempotent. Refunds: remaining-amount check under row locks; partial refunds tracked. Admin queue in Admin → Payments + admin email. Customer result page explains "payment received — being reviewed". | 6 DB tests |
| 5 | CSP | Enforced CSP + strict nonce-based report-only CSP, built from an audit of external resources. Report endpoint `/api/csp-report` (off unless `CSP_REPORTS=1`). | `csp.test.ts` (6), e2e (no enforced violations) |
| 6 | Docs | Counts, R2 setup, env vars and deployment status corrected in all docs. | — |
| 7 | Tests | All commands run; results in `TEST_REPORT.md`. | — |
| 8 | Regression | 12 new e2e tests for the new modules; all pass. | `tests/e2e/features.spec.ts` |

Also fixed during testing: `/api/assistant` returned 500 for an empty message list (now 400).

## Completed features

### Public website

- **Homepage** built from the database: announcement bar, hero, featured categories, trending, best-selling and latest products, website/WordPress/SaaS rows, membership offer, why-choose-us, reviews, FAQ, newsletter.
- **Navigation:** responsive header with categories dropdown, live search suggestions, cart count and login/register; mobile drawer; footer; floating WhatsApp button.
- **Catalogue:**
  - search, plus filters for category, price range, technology, product type, rating, featured and members-only
  - sorting by newest, popular, rating and price (both directions)
  - pagination and product badges
- **Pages:** category pages (subcategories supported); SEO product pages with gallery, features, tech/framework, requirements, installation, video embed, demo link, included files, license/support terms, version and last-updated date, changelog, FAQ, reviews, related products, add-to-cart and buy-now; membership page with comparison table; CMS pages (about, contact, terms, privacy, refund, download policy).
- **Language and currency:** English/Bangla and BDT/USD toggles.
- **SEO:** dynamic metadata, Open Graph/Twitter cards, canonical URLs, breadcrumbs (JSON-LD), Product and Organization structured data, `sitemap.xml`, `robots.txt`.

### Commerce

- **Cart:**
  - stored in Postgres for signed-in users and in an httpOnly cookie for guests, merged on login
  - license quantities, coupons, membership discount, configurable tax, server-side totals
- **Checkout:**
  - name, email, phone and billing details; guest checkout that the admin can switch off
  - an idempotency key per checkout, so resubmitting reuses the order
  - already-owned products are blocked, so duplicate entitlements are impossible
- **Orders and invoices:** unique order numbers such as `SH-YYMMDD-000123`; invoices are generated on payment and can be printed or saved as PDF.
- **Payment architecture:** a modular adapter for each provider. Orders are marked paid only after the provider confirms; the server then matches amount, currency and reference and calls the transactional, idempotent `mark_order_paid`. It handles:
  - success, fail, cancel and IPN callbacks, and webhooks
  - duplicate-callback protection and payment event records
  - refunds, both through the provider API and record-only
  - admin "verify with provider" and audited manual confirmation
- **Gateways:**
  - SSLCommerz: init, validation API, risk hold, refund, re-query
  - bKash: tokenized create, execute, status and refund
  - Stripe: Checkout, signed webhook, return verification, refund
  - Nagad and Rocket: available through SSLCommerz; direct Nagad is clearly disabled (see Incomplete)

### Membership

- Monthly, yearly and lifetime plans. Admins set price, sale price, duration, store discount, benefits, daily and total download limits, renewal, active/popular flags, and which products are included (all eligible products, or a specific list).
- Activation, renewal (extends the expiry date), upgrade/downgrade (replaces the current plan), cancellation (access continues until the end of the paid period), and admin extend/cancel/revoke/restore. History is recorded.
- Lifetime memberships never expire unless revoked with a written reason.

### Secure downloads

- Files are kept in a private R2 bucket; the storage key never reaches customers.
- `/api/downloads` handles each request in order:
  1. same-origin check
  2. authentication
  3. rate limit
  4. access decision (purchase or membership, product eligibility, limits, expiry, suspension)
  5. picks the current or a specific version
  6. signs the URL first, then atomically consumes the download (row lock, audit log)
  7. redirects to a signed Worker URL (`/api/files/download?t=…`) valid for 5 minutes
- Download history, remaining-download counts, admin revoke/restore/reset, file replacement with history kept, and version-specific downloads.
- Admin uploads go through a signed, admin-only Worker URL into the private bucket; the server checks extension, size and magic bytes.

### Accounts and dashboards

- **Authentication** (Supabase Auth):
  - register, login, logout, email verification, forgot/reset password, change password
  - optional Google login, account deletion request
  - roles: customer, admin, super_admin
- **Customer dashboard:** overview (statistics and activity), orders and invoices with a pay-now retry, downloads, membership, licenses (domain activations with deactivate), download history, wishlist, reviews (verified purchasers only, moderated), profile, security, and support tickets (create and reply).
- **License API:** `/api/licenses` to activate, deactivate and check, with per-license domain limits.
- **Admin dashboard (`/admin`):**
  - **Overview:** live statistics and charts for revenue, sales and new customers; top products; recent transactions; integration warnings.
  - **Catalogue:** products (create, edit, publish, archive, delete; versions and changelog; file uploads; gallery; pricing; membership eligibility; license and download limits; SEO), and categories (create, edit, delete, reorder, nest).
  - **Sales:** orders (search and filters, detail, payment events, verify, manual confirm, refund, cancel, resend invoice, revoke/restore access, notes), payments (history, provider status, **payment review queue**) and incomplete orders.
  - **Customers:** search, detail, suspend/restore, roles (super admin only), grant/revoke product access, reset download counts, grant membership, download and support history.
  - **Memberships and coupons:** plans and members (extend, cancel, revoke, restore, history); coupons (percentage or fixed; product, category or membership scope; expiry, limits, minimum purchase, maximum discount, first order).
  - **Engagement:** reviews (approve, reject, delete, respond) and support (status, priority, staff replies emailed to the customer).
  - **Content and settings:** homepage sections, FAQ, pages, video reviews; settings for brand, contact, social, currency, tax, checkout, payment toggles, manual bKash/Nagad, SEO, maintenance mode, footer, security, membership, offer bar, coupon popup, AI assistant and the incomplete orders tracker.
  - **Operations:** email logs with retry, newsletter CSV export, and audit logs.

### Marketing and recovery (added 2026-11-29)

- **Incomplete orders tracker:** checkout saves name/phone/email while the buyer types (server-priced cart, httpOnly session cookie). When no payment method is on, checkout shows a "call me back" form instead. Leads convert automatically when a matching order is paid. Admin → Incomplete orders: stats, Call / WhatsApp (pre-written Bangla message) / Email, status, notes, delete, CSV export, clean-up. Optional n8n/Make/Zapier webhook after N quiet minutes. Guide: `docs/INCOMPLETE_ORDERS.md`.
- **Video reviews:** `/reviews` page with YouTube reviews/tutorials/setup guides; Admin → Video reviews.
- **AI chat assistant:** "Ask AI" bubble; understands English, Bangla and Banglish; answers from the real catalogue, plans and FAQs. Uses Claude when `ANTHROPIC_API_KEY` is set.
- **Conversion features:** offer bar with countdown, coupon popup, sale end dates, product view counter, "Single purchase vs Membership" comparison, mobile bottom navigation, WhatsApp button.
- **Payment review queue:** Admin → Payments lists payments that were not applied automatically (see the security patch above).

### Platform

- **Database:**
  - 8 SQL migrations: **42 tables**, 17 enums, business functions and triggers, RLS on every table
  - seed data: 17 categories, 12 DEMO products, 3 plans, DEMO reviews, FAQs, homepage content, settings
  - TypeScript types generated from the migrations (`npm run db:types`)
- **Email:** 14 React Email templates through Resend, with logging and retry. Auth emails go through Supabase Auth.
- **Security:** see `docs/SECURITY_CHECKLIST.md`.
- **Cloudflare:** `wrangler.jsonc` (R2 binding `FILES`, production and preview), `open-next.config.ts`, deploy scripts, CI workflow; `npm run cf:build:win` for Windows.
- **Daily maintenance endpoint:** expires access, membership reminders, auto-cancels unpaid orders after 48 h, sends quiet leads to the webhook.

## Incomplete or limited features (and why)

| Item | Status | Reason / next step |
| --- | --- | --- |
| Production deploy of the security patch | Ready, not deployed | Apply migration 8 and deploy together (`npm run db:migrate` → `npm run cf:build:clean` + deploy). |
| Direct Nagad API | Disabled (labelled) | Needs merchant RSA keys, IP whitelisting and sandbox access. Nagad and Rocket work through SSLCommerz or the manual method. |
| Automatic recurring membership billing | Not implemented | Renewal is manual (button + reminder emails). |
| Automatic refunds for queued payments | By design, manual | The admin refunds in the provider dashboard and closes the queue item. |
| Support ticket attachments | Schema only | No upload UI yet. |
| Bangla translation | Partial | Header, navigation, chat assistant, recovery messages; most page copy is English. |
| Image optimisation | Basic | Native lazy loading; `next/image` on Workers needs Cloudflare Images or a custom loader. |
| Account deletion | Request flow | Admin processes it; legally required order records are kept. |

## Build status (2026-11-30)

- `npm run build`: ✅
- `npm run cf:build`: ✅ (now the clean build; works on Windows)
- `npm run cf:build:win`: ✅ OpenNext build complete

## Credentials still required

| Service | Variables | Needed for | State |
| --- | --- | --- | --- |
| Payment gateways | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`; `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`; `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Online payments | Missing |
| Manual bKash/Nagad | Admin → Settings → Manual payment (your number) | Taking orders right now | Missing |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | All email, incl. payment-review alerts | Missing |
| Cloudflare CI deploy | `CLOUDFLARE_API_TOKEN` (GitHub secret) | Deploys from GitHub Actions | Missing (local wrangler login works) |
| Cron | `CRON_SECRET` (Worker secret) + a scheduler | Daily maintenance | Secret exists locally; scheduler missing |
| Anthropic (optional) | `ANTHROPIC_API_KEY` | Claude answers in the chat | Missing (catalogue mode works) |
| n8n (optional) | webhook URL in Admin → Settings | Automatic recovery messages | Missing |
| Already set | Supabase URL/keys, `FILE_URL_SECRET`, R2 binding | — | Working — but the production values are exposed; rotated replacements are in `.env.production.pending` for the emergency release |
| Owner-only revocations | GitHub token, Supabase personal access token, Cloudflare API tokens, R2 keys, account passwords | Closing the incident | Pending (see the rotation checklist) |

The reference folder's `credential.md.md` was **not** read or used.

## Deployment status

**Production deploy of this patch: not done (as instructed).** The live site runs the code from commit `715bd15`. To ship the patch:

1. Review and commit the changes.
2. Apply `supabase/migrations/20261130000008_security_hardening.sql` (`npm run db:migrate`), which also reloads the API schema cache.
3. Deploy immediately afterwards (`npm run cf:build:win` + `opennextjs-cloudflare deploy`, or CI). Migration and code must go out together: with the migration but old code, a queued payment would still trigger a "payment confirmed" email (no access is granted either way); the new code needs the `payment_reviews` table.
4. Run the e2e suite against the live URL: `E2E_BASE_URL=https://sourcehub.flixbangla.workers.dev npm run test:e2e`.
5. Work through the go-live checklist in `docs/SECURITY_CHECKLIST.md`.
