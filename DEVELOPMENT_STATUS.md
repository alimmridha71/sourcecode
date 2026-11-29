# Development status — SourceHub

**Overall:** the full application is implemented. It builds, typechecks, lints and passes all automated tests: 87 unit/database tests and 36 end-to-end tests.

**It is not production-ready yet.** Real credentials still need to be configured and verified for Supabase, Cloudflare R2, Resend and the payment gateways. The Cloudflare Workers bundle has not been built or deployed from this machine (Windows symlink limitation; the Linux CI workflow is provided).

## Live connection status (updated 2026-11-29)

- **Supabase: connected.** Project `sourcecode` (ref `hummczdommcrusxbleog`, region ap-southeast-2 / Sydney).
  - All 4 migrations and the seed are applied: 12 DEMO products, 17 categories, 3 plans.
  - Live checks passed:
    - the public key sees only published products
    - private files, coupons and the payment functions are blocked
    - signup ignores role metadata
  - Auth settings: redirect allow-list set for localhost:3000 and localhost:3200; minimum password length 8.
- **Test data to remove before going live:**
  - accounts `customer.test@sourcehub.test` (customer) and `admin.test@sourcehub.test` (super admin), with credentials only in `.env.local`
  - test coupon `WELCOME10` (10%), created through the admin UI
- **Checked by hand in the browser against live data:**
  - storefront: homepage, catalogue, product page
  - cart and checkout: guest cart, guest cart merged on login, coupon validation (invalid and valid), checkout's "payments not available" state
  - accounts: customer dashboard, customer blocked from `/admin`
  - admin: dashboard, product list, coupon creation
- **Cloudflare R2: NOT connected.**
  - The R2 access key pair is rejected: HTTP 401 on every call, on both endpoints.
  - Both Cloudflare API tokens fail Cloudflare's own token-verify check ("Invalid API Token").
  - The values are in `.env.local` but need replacing with a working R2 API token.
  - The `sourcecode` bucket also has a public r2.dev URL. Source code must live in a bucket with public access **off**; use a second bucket for thumbnails.
- **Latency:** the Supabase project is in Sydney. Pages making several queries took about 2–5 s from here. A Singapore (ap-southeast-1) project would be noticeably faster for Bangladesh.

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
  7. redirects to a signed URL valid for 5 minutes
- Download history, remaining-download counts, admin revoke/restore/reset, file replacement with history kept, and version-specific downloads.
- Uploads go directly to R2 via a presigned PUT, then the server checks extension, size, HEAD size match and magic bytes.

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
  - **Sales:** orders (search and filters, detail, payment events, verify, manual confirm, refund, cancel, resend invoice, revoke/restore access, notes) and payments (history, provider status).
  - **Customers:** search, detail, suspend/restore, roles (super admin only), grant/revoke product access, reset download counts, grant membership, download and support history.
  - **Memberships and coupons:** plans and members (extend, cancel, revoke, restore, history); coupons (percentage or fixed; product, category or membership scope; expiry, limits, minimum purchase, maximum discount, first order).
  - **Engagement:** reviews (approve, reject, delete, respond) and support (status, priority, staff replies emailed to the customer).
  - **Content and settings:** homepage sections, FAQ, pages; settings for brand, contact, social, currency, tax, checkout, payment toggles, SEO, maintenance mode, footer, security and membership.
  - **Operations:** email logs with retry, newsletter CSV export, and audit logs.

### Platform

- **Database:**
  - 4 SQL migrations: 39 tables (the 4th sets table privileges explicitly, which newer Supabase projects require), 16 enums, 13 functions and triggers, RLS on every table
  - seed data: 17 categories, 12 DEMO products, 3 plans, 5 DEMO reviews, 5 FAQs, homepage content, settings
  - TypeScript types generated from the schema (`npm run db:types`)
- **Email:** 11 React Email templates sent through Resend, with logging, 3 retry attempts and admin retry. Auth emails (verification and reset) are sent by Supabase Auth through Resend SMTP.
- **Security:** see `docs/SECURITY_CHECKLIST.md`.
- **Cloudflare:** `wrangler.jsonc` with production and preview environments, `open-next.config.ts`, deploy scripts, and a CI/CD workflow.
- **Daily maintenance endpoint:** expires access, sends membership-expiring reminders, and auto-cancels unpaid orders.

## Incomplete or limited features (and why)

| Item | Status | Reason / next step |
| --- | --- | --- |
| Direct Nagad API | Disabled (clearly labelled) | Needs merchant-issued RSA keys, IP whitelisting and sandbox access to build and test safely. Nagad and Rocket work through SSLCommerz today. |
| Automatic recurring billing for memberships | Not implemented | Renewal is manual (a "Renew" button plus reminder emails). Charging cards automatically would need Stripe subscriptions; the BD gateways have no simple tokenised recurring API. |
| Support ticket file attachments | Schema only | The `attachment_key` column exists, but there is no upload UI yet. Next step: reuse the presigned-upload flow with `ATTACHMENT_EXTENSIONS`. |
| Bangla translation | Partial | The header, navigation and category names are translated. Page body copy is English; extend `src/lib/i18n.ts`. |
| Image optimisation | Basic | Images use native lazy loading. `next/image` optimisation on Workers needs Cloudflare Images or a custom loader. |
| Content-Security-Policy header | Not set | Other security headers are set. Add a CSP once third-party scripts are final. |
| Account deletion | Request flow | Customers request deletion and an admin processes it, so legally required order records are kept. |
| Cloudflare bundle and deploy | Not done from this machine | Windows symlink `EPERM` (needs Developer Mode or WSL). Use the CI workflow or a Linux/macOS shell. |

## Tests

- **Passed:** typecheck, lint, Next.js build, 87/87 Vitest tests (63 unit, 24 database), 44/44 Playwright tests (desktop and mobile) run against the live Supabase project. Details are in `TEST_REPORT.md`.
- **Failed:** none.
- **Not run:**
  - live payment sandbox round trips, R2, Resend and Supabase Auth email flows (all need credentials)
  - logged-in browser journeys against a seeded Supabase project
  - the OpenNext Workers bundle, which was blocked on Windows

## Build status

- `next build`: ✅ succeeds (61 routes).
- `opennextjs-cloudflare build`: ⚠️ stopped at the symlink step on Windows. Expected to succeed on Linux CI; not yet verified.

## Required credentials

| Service | Variables | Needed for |
| --- | --- | --- |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Everything (catalogue, auth, orders) |
| Cloudflare R2 | `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BUCKET_NAME`, `R2_PUBLIC_ASSETS_URL` (`R2_ENDPOINT` optional) | Uploads and secure downloads |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL` | Transactional email |
| SSLCommerz | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_SANDBOX` | BD cards and mobile banking |
| bKash | `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_SANDBOX` | bKash wallet |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | International cards |
| Cron | `CRON_SECRET` | Daily maintenance endpoint |
| Cloudflare deploy | `CLOUDFLARE_API_TOKEN` (CI) | Deploying the Worker |

The reference folder's `credential.md.md` was **not** read or used, as instructed.

## Deployment status

**Not deployed.** To go live:

1. Set up Supabase (`docs/DATABASE_SETUP.md`).
2. Set up R2 and secrets (`docs/DEPLOYMENT.md`).
3. Set up the gateways (`docs/PAYMENT_SETUP.md`).
4. Deploy from Linux/CI with `npm run deploy`.
5. Complete the go-live checklist in `docs/SECURITY_CHECKLIST.md`.
