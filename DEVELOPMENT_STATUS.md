# Development status — SourceHub

_Last reconciled with the live systems: 2026-12-01. Read-only checks: Cloudflare deployments, Supabase key status and migration tables, GitHub Actions. See `RELEASE_READINESS.md` for the release plan._

**The marketplace is NOT production-ready.** Production runs an older app version. The complete marketplace (migrations 1–9, email, hourly maintenance) runs only on staging. Gateway sandboxes, a Resend sending domain and a custom domain are not set up.

## Added on 2026-12-01 (on staging, not in production)

- **Environment separation.** `config/environments.mjs` is the single source of truth. The build guard:
  - rejects non-allowlisted `NEXT_PUBLIC_*` variables;
  - rejects the other environment's Supabase project;
  - rejects a secret key in a public variable;
  - rejects a foreign app URL;
  - rejects data cached by an earlier build;
  - restores held `.env` files after a crash.

  `check-worker-secrets.mjs` runs before every deploy.
- **CI.** Least-privilege permissions; manual deploys to staging or production with typed confirmation and per-environment variables.
- **Email.** Sender validation, Resend idempotency keys, 3 in-place retries, an exactly-once dedupe key per business event, delivery/bounce webhook (`/api/email/webhook`, Svix-signed), and a setup check plus cron log in Admin → Emails. New templates: ticket created, admin new ticket, payment-review digest, maintenance failure.
- **Scheduled maintenance.**
  - A separate cron Worker (`workers/cron`, hourly, Service Binding, one request per job) runs 8 jobs.
  - The app Worker keeps OpenNext's own entry.
  - Every run is logged in `maintenance_runs`. Each job runs once per period, gets 3 attempts, then sends an admin alert; a cut-off run is retried after 30 minutes.
  - Destructive lead purge is opt-in.
- **SEO.** `NEXT_PUBLIC_ALLOW_INDEXING`: staging is noindex with robots disallow-all. Canonical on the homepage only; `/reviews` added to the sitemap.
- **Migration 9.** `20261201000009_email_and_maintenance.sql` (staging only), with a rollback script.

## Current state at a glance

| Area | State (verified 2026-11-30) |
| --- | --- |
| **Production Worker** | `sourcehub` → https://sourcehub.flixbangla.workers.dev runs **version `d7defa3b-497f-4c9c-9941-82ac89128ff2`**: commit `715bd15`, clean build (no bundled secrets, live code scanned), rotated secrets. Deployed by the **emergency release, completed 2026-11-30** (`docs/EMERGENCY_RELEASE.md`). |
| **Production database** | Supabase `sourcecode` (ref `hummczdommcrusxbleog`, Sydney): migrations **1–7 only**. **Migration 8 is NOT applied** (no `payment_reviews` table; 41 public tables). |
| **Production Supabase keys** | Legacy keys **disabled**, so the exposed service-role key is **revoked** (verified 401). The app uses the new publishable key `rotated_2026_11_30_pub` and secret key `rotated_2026_11_30_srv`. |
| **Marketplace security patch** | Committed and pushed (`be05e01`), **NOT deployed to production**. |
| **Staging** | Separate and deployed: Worker `sourcehub-staging` (version `9ae30fb7-f898-4aa4-9064-1756aad8fc14`) → https://sourcehub-staging.flixbangla.workers.dev, Supabase `sourcecode-staging` (ref `irgwjoegfbrkjaulldsu`, Singapore, **migrations 1–8**, legacy keys disabled), private bucket `sourcecode-staging`. Fully tested (see `STAGING_REPORT.md`). |
| **Test accounts** | Passwords **rotated** 2026-11-30 (production and staging test accounts). New values only in the git-ignored `.env.local` / `.env.staging`. |
| **GitHub / CI** | `alimmridha71/sourcecode`, latest commits `be05e01`, `f7153a6`; CI `verify` green. Production deploys are manual-only and **blocked: the `CLOUDFLARE_API_TOKEN` secret is missing** (no Actions secrets or variables are set). |
| **Payment gateways** | SSLCommerz, bKash, Stripe: **no credentials; sandbox testing NOT done**. Manual bKash/Nagad: off until a number is entered in Admin → Settings. |
| **Email (Resend)** | **Not configured** — no emails are sent. |
| **Custom domain** | **Not configured** — workers.dev addresses only. |
| **Daily maintenance scheduler** | **Not configured** (`/api/cron/maintenance` exists, nothing calls it). |
| **AI assistant** | Catalogue mode live; `ANTHROPIC_API_KEY` not set (optional). |
| **Owner-only revocations** | **Pending:** GitHub token (still valid on 2026-11-30), Supabase personal access token (still valid), Cloudflare API tokens (fail verification; confirm deletion in the dashboard), R2 access keys, Supabase account password + 2FA, `credential.md`. |

Contact settings on production were set by the owner on 2026-11-30 (support email, phone, WhatsApp in international format). The live WhatsApp button links correctly.

**Test data to remove before going live:** accounts `customer.test@sourcehub.test` and `admin.test@sourcehub.test`, coupon `WELCOME10`, the `admin_grant` access on Nova, test ZIPs on Nova and SEO Booster, 12 DEMO products and DEMO reviews.

**Latency:** the production Supabase project is in Sydney. Singapore (like staging) is faster for Bangladesh.

## Latest verification (2026-12-01)

See `TEST_REPORT.md` → *Latest run*. Summary:
- unit + DB 222/222;
- local e2e 102/102 on desktop, mobile and tablet;
- staging e2e 101/102 (1 local network reset);
- staging integration 16/16, including real Resend;
- staging UI journeys 14/14;
- unattended cron runs verified at 05:17 and 06:17 UTC;
- gateway sandboxes not run (no credentials).

## Earlier verification (2026-11-30)

typecheck ✅ · lint ✅ · `npm test` **168 / 168** · `npm run build` ✅ · `npm run test:e2e` **68 / 68** · `npm run cf:build`, `cf:build:clean`, `cf:build:staging` ✅ (no bundled variables, secret scan clean). Staging: e2e against the deployed Worker **68 / 68**, payments **8 / 8**, real-R2 UI journeys **13 / 13** (all re-run after the staging key rotation). Details: `STAGING_REPORT.md`, `TEST_REPORT.md`.

## Marketplace security patch (committed, on staging, NOT in production)

| # | Item | What changed | Verified by |
| --- | --- | --- | --- |
| 1 | R2 private files | Central key policy (`asset-policy.ts`); download route rejects path traversal; bucket has no r2.dev URL or custom domain | `r2-private.test.ts` (7); live wrangler + HTTP checks; real-R2 staging journeys |
| 2 | `reviews_update_own` | Column grants, ownership + purchase re-check, trigger locks ownership/moderation/demo fields and forces the reviewer name; edits go back to moderation | DB tests incl. "cannot move a review to an unpurchased product"; staging UI |
| 3 | Rate limiting | No fail-open for login/register/reset/checkout/download/license: Cloudflare `EDGE_LIMITER` + local fallback; 3 s timeout | `rate-limit.test.ts` (12); staging outage test 29/90 then 0/30 |
| 4 | Payment edge cases | `mark_order_paid` holds late, duplicate, mismatched payments in `payment_reviews` (no access); refunds guarded; admin queue | DB tests; staging payment tests with real concurrency |
| 5 | CSP | **Strict nonce CSP enforced** (no `unsafe-inline` for scripts) | `csp.test.ts` (7); e2e with zero violations |
| 6 | Builds | All Cloudflare builds exclude `.env` files and scan for secrets | `scripts/cf-build-clean.mjs`, `scripts/scan-secrets.mjs` |
| 7 | CI | Pushes never deploy; production deploy is manual with typed confirmation | `.github/workflows/ci.yml` |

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
- **Payment review queue** (marketplace patch — staging only until released): Admin → Payments lists payments that were not applied automatically.

### Platform

- **Database:**
  - 8 SQL migrations: **42 tables**, 17 enums, business functions and triggers, RLS on every table
  - seed data: 17 categories, 12 DEMO products, 3 plans, DEMO reviews, FAQs, homepage content, settings
  - TypeScript types generated from the migrations (`npm run db:types`)
- **Email:** 14 React Email templates through Resend, with logging and retry. Auth emails go through Supabase Auth.
- **Security:** see `docs/SECURITY_CHECKLIST.md`.
- **Cloudflare:** `wrangler.jsonc` (R2 binding `FILES`, rate limiter `EDGE_LIMITER`, production + staging environments), `open-next.config.ts`, clean build/deploy scripts (`npm run cf:build`, `deploy`, `deploy:staging`), CI workflow (manual production deploys).
- **Daily maintenance endpoint:** expires access, membership reminders, auto-cancels unpaid orders after 48 h, sends quiet leads to the webhook.

## Incomplete or limited features (and why)

| Item | Status | Reason / next step |
| --- | --- | --- |
| Marketplace release to production | Ready on staging, **not deployed** | Follow "Migration 8 release procedure" in `RELEASE_READINESS.md` after the blockers there are cleared. |
| Payment gateways | Code ready, **untested against sandboxes** | Need sandbox credentials (SSLCommerz, bKash, Stripe). |
| Direct Nagad API | Disabled (labelled) | Needs merchant RSA keys, IP whitelisting and sandbox access. Nagad/Rocket work through SSLCommerz or the manual method. |
| Automatic recurring membership billing | Not implemented | Renewal is manual (button + reminder emails). |
| Automatic refunds for queued payments | By design, manual | The admin refunds in the provider dashboard and closes the queue item. |
| "All downloads" admin page | Not implemented | Downloads are listed per customer (Admin → Customers → customer) and counted per product. |
| Support ticket attachments | Schema only | No upload UI yet. |
| Bangla translation | Partial | Header, navigation, chat assistant, recovery messages; most page copy is English. |
| Image optimisation | Basic | Native lazy loading; `next/image` on Workers needs Cloudflare Images or a custom loader. |
| Account deletion | Request flow | Admin processes it; legally required order records are kept. |

## Credentials and configuration still required

| Service | Names | Needed for | State |
| --- | --- | --- | --- |
| Payment gateways | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`; `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`; `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Online payments | **Missing** (sandbox first, then live) |
| Manual bKash/Nagad | Admin → Settings → Manual payment | Taking orders without a gateway | Missing (no number entered) |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | All email, incl. payment-review alerts | **Missing** |
| Custom domain | Cloudflare zone + `routes` in `wrangler.jsonc` | Production / staging domains | **Missing** |
| CI deploy | GitHub secret `CLOUDFLARE_API_TOKEN`; variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | Manual production deploys from GitHub | **Missing** (local wrangler login works) |
| Scheduler | Something that calls `POST /api/cron/maintenance` daily with `CRON_SECRET` | Expiry, reminders, auto-cancel, lead webhook | **Not configured** (the secret is set on both Workers) |
| Anthropic (optional) | `ANTHROPIC_API_KEY` | Claude answers in the chat | Missing (catalogue mode works) |
| n8n (optional) | Webhook URL in Admin → Settings | Automatic recovery messages | Missing |
| Working now | Supabase URL + rotated keys, `FILE_URL_SECRET`, `CRON_SECRET` (Worker secrets), R2 binding `FILES` | — | ✅ Production and staging |

The reference folder's `credential.md.md` was **not** read or used.

## Deployment status

- **Production:** version `d7defa3b` (app commit `715bd15`, clean, rotated secrets). The emergency release was completed 2026-11-30. Migration 8 is **not** applied and the marketplace patch is **not** deployed.
- **Staging:** version `9ae30fb7` (marketplace patch, migrations 1–8), deployed separately.
- **Next production release:** see `RELEASE_READINESS.md` (needs owner approval; blockers listed there).
