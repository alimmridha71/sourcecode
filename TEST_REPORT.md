# Test report

**Date:** 2026-11-29 · **Environment:** Windows 11, Node 24.20, Next.js 16.4.6

| Check | Command | Result |
| --- | --- | --- |
| TypeScript (strict) | `npm run typecheck` | ✅ 0 errors |
| ESLint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit + database tests | `npm test` | ✅ **87 / 87 passed** (6 files) |
| End-to-end (Chromium desktop + Pixel 7 mobile) | `npm run test:e2e` | ✅ **44 / 44 passed** against the live Supabase project (36/36 in no-database mode) |
| Next.js production build | `npm run build` | ✅ 61 routes compiled |
| Cloudflare Workers bundle | `npm run cf:build` | ⚠️ Not completed on this Windows machine (see below) |

## Unit tests (`tests/unit`, 63 tests)

| Area | What is verified |
| --- | --- |
| Pricing (`pricing.test.ts`) | Subtotals; membership discount before coupon; percentage, fixed and capped coupons; product-scoped coupons; tax; USD conversion where the parts add up exactly; quantity clamping; invalid prices rejected; no membership discount on membership purchases |
| Coupons (`coupons.test.ts`) | Every rejection reason (inactive, not started, expired, usage limit, per-user limit, login required, first order only, minimum purchase, not applicable) and category/product scopes |
| Entitlements (`entitlements.test.ts`) | Unauthorized download rejected; purchaser allowed; download limits; revoked or expired purchase; membership download; expired or revoked membership rejected; lifetime membership; non-eligible products; per-plan product lists; daily and total membership limits; suspended accounts; archived products |
| Payments (`payments.test.ts`) | Provider verification match: reference, currency, under- and overpayment, float tolerance. **Stripe webhook signature**: valid, tampered, wrong secret, missing header |
| Validation & security helpers (`validation.test.ts`) | Checkout schema ignores client prices and status; register password rules; product schema blocks `javascript:` URLs and sale > regular; upload extension/size rules; filename sanitising (path traversal); magic-byte sniffing; license activation limits; domain normalisation; open-redirect protection; constant-time compare |

## Database tests (`tests/db/rls.test.ts`, 24 tests)

These run the **real migrations and seed** inside PGlite (Postgres 17 compiled to WASM) with a minimal stand-in for Supabase's `auth` schema and roles.

- **Signup:** creates a profile with the customer role, and ignores a `role: super_admin` value in user metadata.
- **Privilege escalation is blocked:**
  - a customer cannot change their own role or insert a role row
  - a plain admin cannot change roles
  - a super admin can change other users' roles, but not their own
  - column grants stop customers from editing `status` or `email`
  - suspended admins lose `is_admin()`
- **Catalogue RLS:**
  - anon sees published products but not drafts
  - `product_files` and `coupons` are denied to anon and return no rows to customers, while admins can read them
  - customers cannot write to the catalogue
- **Orders:**
  - customers cannot insert orders or entitlements
  - `mark_order_paid` and `consume_download` are not callable by browser roles
  - amount and currency mismatches are rejected
  - a successful payment grants the entitlement, license and invoice and increments sales
  - **calling it again returns `already_paid`**, and a **duplicate purchase does not create a duplicate entitlement**
  - customers see only their own orders, entitlements and licenses
  - guest orders are claimed only after email confirmation
  - a full refund revokes entitlements, and refunding more than the total is rejected
  - coupon redemptions are counted once per order
- **Downloads:**
  - purchase download limits are enforced atomically
  - another user's entitlement cannot be used
  - membership daily limits and expiry are enforced
  - renewing the same plan extends it; lifetime memberships have no expiry
- **Reviews and support:**
  - only verified purchasers can review, and reviews are always created as pending
  - customers cannot post as staff or read other users' tickets
- **Rate limiting:** the fixed window allows exactly N requests.

## End-to-end tests (`tests/e2e/storefront.spec.ts`, 22 scenarios × 2 viewports)

The suite adapts to whichever mode it finds. With Supabase configured, it also checks:

- live catalogue data, search and price filters
- product structured data
- guest add-to-cart with server-side prices
- that checkout never offers an unconfigured gateway

Connecting the live project also exposed a real problem that the in-memory tests had hidden. Newer Supabase projects don't automatically grant table access to the API roles, so every query was refused.

- **Fix:** migration `20261129000004_grants.sql` now grants access explicitly, then removes the operations the browser must never perform.
- **Test change:** the PGlite harness no longer grants access automatically, so the database tests now prove the migrations work on their own.

These ran against `next start` **without** Supabase credentials, so they check the explicit "setup required" mode.

- **Pages:** the homepage, catalogue (empty state, no fake products), empty cart and 404 page render, with no horizontal overflow on 5 key pages at desktop or mobile width.
- **Responses:** security headers are present, `X-Powered-By` is absent, and `robots.txt` blocks `/admin` and `/account`.
- **Access control:** `/account/*` and `/admin/*` redirect to login, and the login form shows a clear "not available" error instead of crashing.
- **API hardening:**
  - a download without a session redirects to login
  - a **cross-origin download POST returns 403 (CSRF)**
  - an **unsigned Stripe webhook returns 400**
  - the cron endpoint without the secret returns 401
  - the license API rejects invalid input
  - **a forged `?status=paid` result URL never shows "Payment verified"**
  - a bKash callback without an id fails safely

The tests caught and led to fixes for four problems:

- the cron route returned 500 instead of 401
- `/cart` crashed when the database was not configured
- the mobile account and sign-up icon links had no accessible name
- the unconfigured-auth redirect was missing its `next` parameter

## Not covered by automated tests (needs real credentials)

- **Gateway round trips:** live SSLCommerz, bKash and Stripe sandbox flows (initiate → pay → callback → verify) need sandbox credentials. The verification logic, idempotency and DB effects are covered above; the HTTP calls to the providers are not.
- **R2:** presigned upload and download against a real bucket.
- **Resend:** email delivery.
- **Supabase Auth flows:** real email verification, password reset and Google OAuth.
- **Full browser journeys against a seeded Supabase project:** buy → download → review, and the admin CRUD screens. Run `npm run test:e2e` with `E2E_BASE_URL` pointing at a staging deployment, and extend the spec with logged-in journeys.

## Cloudflare bundle on Windows

`opennextjs-cloudflare build` completed the Next.js build and started bundling. It then stopped with `EPERM: operation not permitted, symlink`, because Windows needs Developer Mode or an elevated shell to create symlinks. This is an environment limitation, not a code error.

The included GitHub Actions workflow runs `npm run cf:build` on Ubuntu. You can also enable Developer Mode, or build in WSL.
