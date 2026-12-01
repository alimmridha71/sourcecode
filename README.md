# SourceHub — Source Code & Digital Product Marketplace

A marketplace for selling website source code, scripts, SaaS templates, WordPress themes/plugins and other digital products. Built for Bangladesh first (BDT, bKash, SSLCommerz) with international card payments through Stripe.

**Stack:** Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, RLS) · Cloudflare R2 (private files) · Resend + React Email · Cloudflare Workers via OpenNext · Vitest · Playwright.

> Current status, test results and what still needs credentials: see [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md). Release plan and readiness: [RELEASE_READINESS.md](RELEASE_READINESS.md).

## Features

- **Storefront:** a homepage built from the database (hero, category rows, trending/best-selling/latest, membership offer, reviews, FAQ, newsletter), a catalogue with filters, sorting and pagination, category pages, live search suggestions, and product pages (gallery, changelog, FAQ, reviews, structured data). It also has wishlist, cart (guest cart is merged into the account on login), coupons, checkout, a WhatsApp button, and English/Bangla and BDT/USD toggles.
- **Payments:** SSLCommerz, bKash Tokenized Checkout and Stripe Checkout. An order becomes paid only after the server verifies the payment with the provider, checking the amount, currency and reference. Payments are processed through one idempotent, transactional Postgres function (`mark_order_paid`).
- **Membership:** monthly, yearly and lifetime plans. Admins choose which products each plan includes and set daily and total download limits. Plans also give a store discount, and support renewal, upgrade, downgrade and cancellation.
- **Secure downloads:** files live in a private R2 bucket. Before a download, the server checks the purchase or membership, the download limits and the account status. It then records the download atomically and redirects to a signed URL that expires after 5 minutes.
- **Licenses:** each purchase gets a license key. Domain activation limits are enforced by the `/api/licenses` API.
- **Customer dashboard:** orders and invoices, downloads (including older versions), membership, licenses, download history, wishlist, reviews, profile, security settings and support tickets.
- **Admin (`/admin`):** live statistics and charts; products (versions, R2 uploads, gallery); categories; orders (verify with the provider, manual confirmation with an audit record, refunds, revoke/restore access, resend invoice); payments; customers (suspend, roles, grant access); memberships; coupons; reviews; support; content (homepage, FAQ, pages); emails and newsletter export; audit logs; settings.

## Quick start (local)

```bash
cd sourcehub
npm install
cp .env.example .env.local        # fill in Supabase keys at minimum
npm run demo:screenshots          # regenerate DEMO product screenshots (already committed)
npm run dev
```

Then follow [docs/DATABASE_SETUP.md](docs/DATABASE_SETUP.md) to apply the migrations and seed. Make your first account a super admin with the SQL in that guide.

Without Supabase credentials the app still runs, but in a clearly labelled **setup required** state: the catalogue is empty and accounts are disabled.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production Next.js build |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm test` | Vitest: unit tests + database tests (real migrations on PGlite) |
| `npm run test:e2e` | Playwright end-to-end tests (desktop, mobile, tablet) |
| `npm run test:staging` / `test:staging:ui` | Real staging integration tests (payments flow, Resend email, maintenance) / staging UI journeys with real R2 |
| `npm run db:types` | Regenerate `src/types/database.ts` from the migrations |
| `npm run cf:build` | Build the Cloudflare Workers bundle without `.env` files + secret scan (any OS) |
| `npm run cf:build:staging` | Guarded staging build (environment separation + secret scan) |
| `npm run check:secrets:staging` / `check:secrets:production` | List Worker secret names; fail if a required one is missing |
| `npm run deploy:staging` | Guarded staging build + secrets check + deploy to the staging Worker |
| `npm run preview` / `npm run deploy` | Local Workers preview / production deploy (owner approval only — see `RELEASE_READINESS.md`) |

## Documentation

- [docs/DATABASE_SETUP.md](docs/DATABASE_SETUP.md) — Supabase project, migrations, seed, first admin, Auth settings
- [RELEASE_READINESS.md](RELEASE_READINESS.md) — what is verified where, production blockers, release and rollback procedure
- [STAGING_REPORT.md](STAGING_REPORT.md) — staging verification results
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Cloudflare Workers, R2, secrets, custom domain, email (Resend), hourly cron
- [docs/PAYMENT_SETUP.md](docs/PAYMENT_SETUP.md) — SSLCommerz, bKash, Stripe, Nagad/Rocket notes, testing
- [docs/SECURITY_CHECKLIST.md](docs/SECURITY_CHECKLIST.md) — controls implemented and the go-live checklist
- [TEST_REPORT.md](TEST_REPORT.md) — what is tested and the latest results
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) — completed and incomplete features, required credentials

## Project layout

```
src/
  app/(store)/        storefront, cart, checkout, auth pages, /account dashboard
  app/admin/          admin dashboard
  app/api/            payments (callbacks/webhooks), downloads, licenses, search, cron, email webhook
  actions/            server actions (auth, cart, checkout, account, admin/*)
  lib/                env, supabase clients, auth guards, pricing, coupons,
                      entitlements, payments/*, cloudflare (R2), email, security
  components/         ui, layout, products, cart, checkout, dashboard, admin, home
  emails/             React Email templates
supabase/migrations/  schema, business functions, RLS policies
supabase/seed.sql     DEMO catalogue, plans, FAQs, homepage content, settings
  lib/maintenance/    scheduled jobs + run tracking (called by the cron Worker)
config/environments.mjs  production/staging definitions used by the build and deploy guards
workers/cron/         tiny cron Worker: hourly trigger → app /api/cron/maintenance per job (Service Binding)
tests/                unit, db (PGlite), e2e (Playwright), staging (real staging services)
```

The design draws on the reference site's look (purple-to-magenta gradient, white product cards with a price ribbon, gradient-outlined buttons). All code, copy, demo artwork and branding are original.
