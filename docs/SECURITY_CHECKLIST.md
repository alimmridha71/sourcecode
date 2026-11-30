# Security checklist

Last reviewed: 2026-11-30 (secret exposure incident + staging verification). "Code" = implemented and tested in the repository. "Live" = verified against the real service.

## Implemented controls

| Area | Control | Where | Status |
| --- | --- | --- | --- |
| Secrets | All credentials come from env vars / Cloudflare secrets; none hard-coded. Only `NEXT_PUBLIC_*` reach the browser. `.env*` git-ignored. | `src/lib/env.ts`, `.env.example` | Code |
| Service role | Service-role client is `server-only`, used only after server-side authorization | `src/lib/supabase/admin.ts` | Code |
| RLS | Enabled on all **42** tables; customers read only their own rows; drafts hidden | `supabase/migrations/*` | Code; migrations 1–7 live |
| Privilege escalation | Roles in `user_roles`; only super admins change roles (never their own); signup ignores role metadata; column grants on profiles | migrations + `tests/db` | Code + live |
| **Reviews** | Customers can insert only content columns and update only `rating`, `title`, `body` (column grants). Update policy re-checks ownership **and** an active purchase on every edit. Trigger `guard_review_write` rejects changes to `user_id`, `product_id`, `status`, `is_demo`, `admin_response`, `responded_at`, `reviewer_name`, `created_at`, and sends edited reviews back to moderation. | `20261130000008_security_hardening.sql` | Code (**not applied live yet**) |
| Server-side authz | Role read from the DB on every request; suspended users lose access | `src/lib/auth/session.ts` | Code |
| Prices | Totals computed on the server from DB prices; no price fields in the checkout schema | `src/lib/pricing.ts` | Code |
| **Payments** | Provider verification + amount/currency/reference match; `mark_order_paid` re-checks under row locks. Late payment for a cancelled order, payment on a refunded order, a second payment for a paid order, amount (under **or** over) and currency mismatches → **no access granted**, queued in `payment_reviews` (deduplicated), admin emailed, shown in Admin → Payments. Duplicate callbacks for the same payment are idempotent. | migration 0008, `src/lib/payments/service.ts`, `components/admin/payment-review-queue.tsx` | Code (**not applied live yet**) |
| **Refunds** | Order + payment row locks serialise concurrent refunds; explicit remaining-amount check; partial refunds tracked; sub-cent/zero amounts rejected | `mark_order_refunded` | Code (**not applied live yet**) |
| Webhooks | Stripe signature verified (Web Crypto); unsigned or tampered → 400 | `api/payments/stripe/webhook` | Code |
| **R2 storage** | One private bucket bound as `FILES`. `images/` served only as images by `/api/assets`; `products/` served only by `/api/files/download` with a ≤15-minute HMAC token issued after the entitlement check. Path traversal rejected. | `lib/cloudflare/asset-policy.ts`, routes, `tests/unit/r2-private.test.ts` | Code + **live: r2.dev disabled, no custom domain, private-key URL → 404, unsigned download → 403 (checked 2026-11-30)** |
| Downloads | Entitlement/membership/limit/suspension checks; atomic `consume_download`; `no-store`; audit log | `api/downloads` | Code |
| Uploads | Extension allow-list, size caps, sanitized names, signed admin upload URL, magic-byte sniffing | `lib/cloudflare/files.ts` | Code |
| CSRF | Server Actions verify Origin; POST route handlers check Origin / Sec-Fetch-Site | `lib/security/request.ts` | Code |
| XSS | No `dangerouslySetInnerHTML` for user content; JSON-LD escapes `<`; `javascript:` URLs rejected | `components/ui/text-content.tsx` | Code |
| **CSP** | Enforced strict policy: per-request nonce + `strict-dynamic` for scripts (**no `unsafe-inline`/`unsafe-eval`**), `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `connect-src 'self'`, YouTube frames only, `form-action` limited to self + Stripe/SSLCommerz/bKash/Supabase/Google. Same CSP on request and response (Next.js 16 copies proxy response headers onto the rendered request). | `lib/security/csp.ts`, `src/proxy.ts` | Code + **staging: zero violations on public and admin pages** (not in production yet) |
| **Rate limiting** | Postgres-backed limits (shared across Workers: 60/60 exact on staging). If the DB limiter fails, login/registration/reset/checkout/download/license must pass the Cloudflare `EDGE_LIMITER` binding (10/min per key, shared across instances) **and** a per-isolate limiter; 3 s timeout | `lib/security/rate-limit.ts`, `wrangler.jsonc` | Code + **staging outage test: 29/90 then 0/30 allowed** |
| Lead capture | Same-origin only, rate limited, products/prices taken from the server cart, httpOnly session cookie, admin-only RLS, webhook URLs must be public https | `api/checkout/lead`, migration 0007 | Code + live |
| Open redirects | `safeRedirectPath` for all `next` params | `lib/utils.ts` | Code |
| Audit logging | Admin mutations, payments, refunds, role changes, payment review queue, lead exports | `lib/security/audit.ts`, SQL | Code |
| Headers | nosniff, frame-options, referrer-policy, permissions-policy, HSTS; no `X-Powered-By` | `next.config.ts` | Code + live |
| CSV injection | Newsletter and lead exports escape formula prefixes | export routes | Code |

## Secret exposure incident — 2026-11-30

Secret values are never written in this document or in any log; only names.

### Exposure inventory

How it was checked: the deployed Worker code for `sourcehub` and `sourcehub-staging` was downloaded through the Cloudflare API and scanned with `scripts/scan-secrets.mjs`. That script loads known values from `.env.local`, `.env.staging`, `.env.production.pending` and the credentials pasted in chat, and reports names and counts only. All 15 commits and every git object, all 28 CI job logs (14 runs) and the local `.next` / `.open-next` folders were scanned the same way.

| Credential (name) | Where it was exposed | Severity | Status |
| --- | --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` (production, legacy JWT) | Production Worker code (×4); chat; `.env.local` | **High** — full database access, bypasses RLS | New key `rotated_2026_11_30_srv` created and verified; **revoke via the emergency release** (`docs/EMERGENCY_RELEASE.md`) |
| `CRON_SECRET` (production) | Production Worker code | Low (only runs the maintenance job) | New value prepared; applied by the emergency release |
| `FILE_URL_SECRET` (production) | Production Worker code | Medium (could sign download links) | New value prepared; applied by the emergency release |
| `E2E_ADMIN_PASSWORD` (production super-admin test account) | Production Worker code; `credential.md` | **High** | **Rotated 2026-11-30**; old password verified rejected, new one works |
| `E2E_CUSTOMER_PASSWORD` (production test customer) | Production Worker code; `credential.md` | Low | **Rotated 2026-11-30**; verified |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (production, legacy) | Public by design (browser) | Low | Replaced by publishable key `rotated_2026_11_30_pub` in the emergency release; legacy key disabled in step 6 |
| Supabase personal access token (`sbp_…`) | Chat | **High** — manages all projects | **Owner action** (dashboard only) |
| GitHub personal access token (`ghp_…`) | Chat | **High** — repository write | **Owner action** |
| Cloudflare API tokens (`cfut_…`, `cfat_…`) | Chat | High | **Owner action** (both failed verification earlier, but revoke anyway) |
| R2 access key ID + secret | Chat | Medium | **Owner action** (rejected with 401 earlier, but revoke anyway) |
| Supabase account password | Chat; `credential.md` | **High** | **Owner action** — change it and enable 2FA |
| Staging keys and passwords | Never left `.env.staging` / Worker secrets | — | Staging rotated anyway in the rehearsal (new keys, legacy keys disabled) |

Not exposed: git history (only `.env.example` was ever committed), CI logs, GitHub Actions secrets (there are none), and the staging Worker code. Git config and the remote URL hold no token.

### Rotation checklist

- [x] Production test-account passwords (`E2E_ADMIN_PASSWORD`, `E2E_CUSTOMER_PASSWORD`). New values are only in `.env.local`.
- [x] New production Supabase publishable + secret keys created and verified (not in use yet)
- [x] New production `FILE_URL_SECRET` and `CRON_SECRET` generated (not in use yet)
- [x] Staging: new keys, new `FILE_URL_SECRET`/`CRON_SECRET`, legacy keys disabled, old key verified rejected
- [ ] **Emergency release** (needs approval): new Worker secrets + clean rebuild of the current version, then disable legacy production keys
- [ ] Supabase → Account → Access Tokens: revoke the token pasted in chat, create a new one (only needed for scripted database work)
- [ ] GitHub → Settings → Developer settings → Tokens: revoke the pasted token. If one is still needed, create a **fine-grained** token for `alimmridha71/sourcecode` only.
- [ ] Cloudflare → My Profile → API Tokens: delete both pasted tokens. For CI, create one "Edit Cloudflare Workers" token and store it **only** as GitHub secret `CLOUDFLARE_API_TOKEN`.
- [ ] Cloudflare → R2 → Manage API tokens: delete the pasted R2 token (the app uses the R2 binding and needs no keys)
- [ ] Supabase account password changed and 2FA enabled; 2FA on GitHub and Cloudflare too
- [ ] `credential.md` (outside the repo) holds plaintext tokens and the old test passwords: delete it or move it into a password manager
- [ ] After the emergency release: update `.env.local` with the pending values and delete `.env.production.pending`

### Controls added after the incident

- Every Cloudflare build (`cf:build`, `deploy`, `preview`, `deploy:staging`, CI) runs `scripts/cf-build-clean.mjs`. It hides all `.env*` files, passes in only `NEXT_PUBLIC_*`, and **fails** if the bundle contains a non-public variable or any known secret value.
- `npm run scan:secrets` scans `.open-next` and `.next`. "Scanning the deployed Worker" in DEPLOYMENT.md scans the live code.
- CI no longer deploys on push. Production deploys need a manual run with the typed confirmation `deploy-production`.


## Go-live checklist

- [x] R2 source bucket has no r2.dev URL and no custom domain (verified 2026-11-30 with wrangler)
- [ ] Apply migration `20261130000008_security_hardening.sql` to the live database, then deploy the patched code **together** (the code expects the new `needs_review` result and `payment_reviews` table)
- [ ] `FILE_URL_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` set only as Worker secrets
- [ ] Supabase Auth: email confirmation on, Site URL and redirect URLs set to the production domain
- [ ] Remove test accounts (`customer.test@…`, `admin.test@…`), test coupon, test ZIPs and DEMO products/reviews
- [ ] Rotate every credential that was pasted into chat or stored in `credential.md` (Supabase, GitHub, Cloudflare tokens)
- [ ] Payment gateways: live credentials, `SSLCOMMERZ_SANDBOX=false`, `BKASH_SANDBOX=false`, live Stripe webhook secret; one real low-value transaction per gateway, then refund
- [ ] `ADMIN_NOTIFICATION_EMAIL` set, so payment-review emails reach you
- [ ] Daily scheduler for `/api/cron/maintenance`
- [ ] Resend domain verified (SPF/DKIM); Supabase SMTP set to Resend
- [ ] Cloudflare WAF / Bot Fight Mode on the zone; Supabase backups enabled
- [ ] Legal pages reviewed by the business owner

## Residual risks

- **Until the emergency release runs, the live production Worker still contains the active service-role key, `CRON_SECRET` and `FILE_URL_SECRET`** (server-side code, readable by Cloudflare account members). See the incident section above.

- **CSP styles** still allow `unsafe-inline` (React style attributes cannot carry a nonce).
- **Cloudflare rate limiter is approximate** (per location, eventually consistent): under a burst during a DB-limiter outage, ~29 of 90 requests passed before it closed.
- **Payment review queue needs a human.** Exceptional payments are held, not refunded automatically; the admin must refund them in the provider dashboard and close the item.
- **Account deletion is a request flow**; order records are retained.
