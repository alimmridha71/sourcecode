# Security checklist

> **Status (2026-12-01):** Staging runs the complete marketplace (app `b1805f05`, cron Worker `sourcehub-cron-staging`, migrations 1–9, Resend test email). Production is unchanged (`d7defa3b`, migrations 1–7; migrations 8 and 9 not applied). Blockers: `RELEASE_READINESS.md` §4.

Last reconciled: 2026-11-30. Status column: **Code** = implemented and tested in the repository. **Staging** = deployed and verified on the staging stack. **Production** = verified on the live site.

**Production today** runs app commit `715bd15` as clean version `d7defa3b` (emergency release completed 2026-11-30). Rows marked "not in production" belong to the marketplace security patch (commit `be05e01`, migration 8), which is **not deployed and not applied** to production yet.

## Implemented controls

| Area | Control | Where | Status |
| --- | --- | --- | --- |
| Secrets | All credentials come from Worker secrets / env vars; none hard-coded. Only `NEXT_PUBLIC_*` reach the browser. `.env*` git-ignored. Cloudflare builds exclude `.env` files and are scanned for secrets. | `src/lib/env.ts`, `scripts/cf-build-clean.mjs` | Code + production (live code scanned clean) + staging |
| Service role | Service-role client is `server-only`, used only after server-side authorization | `src/lib/supabase/admin.ts` | Code |
| RLS | Enabled on every table (42 with migration 8; production has 41 — migrations 1–7); customers read only their own rows; drafts hidden | `supabase/migrations/*` | Code; production (1–7); staging (1–8) |
| Privilege escalation | Roles in `user_roles`; only super admins change roles (never their own); signup ignores role metadata; column grants on profiles | migrations + `tests/db` | Code + live |
| **Reviews** | Customers can insert only content columns and update only `rating`, `title`, `body` (column grants). Update policy re-checks ownership **and** an active purchase on every edit. Trigger `guard_review_write` rejects changes to `user_id`, `product_id`, `status`, `is_demo`, `admin_response`, `responded_at`, `reviewer_name`, `created_at`, and sends edited reviews back to moderation; the reviewer name comes from the profile. | `20261130000008_security_hardening.sql` | Code + staging; **not in production** |
| Server-side authz | Role read from the DB on every request; suspended users lose access | `src/lib/auth/session.ts` | Code |
| Prices | Totals computed on the server from DB prices; no price fields in the checkout schema | `src/lib/pricing.ts` | Code |
| **Payments** | Provider verification + amount/currency/reference match; `mark_order_paid` re-checks under row locks. Late payment for a cancelled order, payment on a refunded order, a second payment for a paid order, amount (under **or** over) and currency mismatches → **no access granted**, queued in `payment_reviews` (deduplicated), admin emailed, shown in Admin → Payments. Duplicate callbacks for the same payment are idempotent. | migration 0008, `src/lib/payments/service.ts`, `components/admin/payment-review-queue.tsx` | Code + staging; **not in production** |
| **Refunds** | Order + payment row locks serialise concurrent refunds; explicit remaining-amount check; partial refunds tracked; sub-cent/zero amounts rejected | `mark_order_refunded` | Code + staging; **not in production** |
| Webhooks | Stripe signature verified (Web Crypto); unsigned or tampered → 400 | `api/payments/stripe/webhook` | Code |
| **R2 storage** | One private bucket bound as `FILES`. `images/` served only as images by `/api/assets`; `products/` served only by `/api/files/download` with a ≤15-minute HMAC token issued after the entitlement check. Path traversal rejected. | `lib/cloudflare/asset-policy.ts`, routes, `tests/unit/r2-private.test.ts` | Code + **live: r2.dev disabled, no custom domain, private-key URL → 404, unsigned download → 403 (checked 2026-11-30)** |
| Downloads | Entitlement/membership/limit/suspension checks; atomic `consume_download`; `no-store`; audit log | `api/downloads` | Code |
| Uploads | Extension allow-list, size caps, sanitized names, signed admin upload URL, magic-byte sniffing | `lib/cloudflare/files.ts` | Code |
| CSRF | Server Actions verify Origin; POST route handlers check Origin / Sec-Fetch-Site | `lib/security/request.ts` | Code |
| XSS | No `dangerouslySetInnerHTML` for user content; JSON-LD escapes `<`; `javascript:` URLs rejected | `components/ui/text-content.tsx` | Code |
| **CSP** | Enforced strict policy: per-request nonce + `strict-dynamic` for scripts (**no `unsafe-inline`/`unsafe-eval`**), `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `connect-src 'self'`, YouTube frames only, `form-action` limited to self + Stripe/SSLCommerz/bKash/Supabase/Google. Same CSP on request and response (Next.js 16 copies proxy response headers onto the rendered request). | `lib/security/csp.ts`, `src/proxy.ts` | Code + staging (zero violations on public and admin pages); **not in production** (production has the basic security headers only) |
| **Rate limiting** | Postgres-backed limits (shared across Workers: 60/60 exact on staging). If the DB limiter fails, login/registration/reset/checkout/download/license must pass the Cloudflare `EDGE_LIMITER` binding (10/min per key, shared across instances) **and** a per-isolate limiter; 3 s timeout | `lib/security/rate-limit.ts`, `wrangler.jsonc` | Code + staging (outage test: 29/90 then 0/30 allowed); **not in production** (production has the older DB-only limiter) |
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
| `SUPABASE_SERVICE_ROLE_KEY` (production, legacy JWT) | Production Worker code (×4); chat; `.env.local` | **High** — full database access, bypasses RLS | **Revoked 2026-11-30** (legacy keys disabled; replaced by `rotated_2026_11_30_srv`) |
| `CRON_SECRET` (production) | Production Worker code | Low (only runs the maintenance job) | **Rotated 2026-11-30** |
| `FILE_URL_SECRET` (production) | Production Worker code | Medium (could sign download links) | **Rotated 2026-11-30** |
| `E2E_ADMIN_PASSWORD` (production super-admin test account) | Production Worker code; `credential.md` | **High** | **Rotated 2026-11-30**; old password verified rejected, new one works |
| `E2E_CUSTOMER_PASSWORD` (production test customer) | Production Worker code; `credential.md` | Low | **Rotated 2026-11-30**; verified |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (production, legacy) | Public by design (browser) | Low | **Replaced and disabled 2026-11-30** |
| Supabase personal access token (`sbp_…`) | Chat | **High** — manages all projects | **Owner action** — still valid on 2026-11-30 |
| GitHub personal access token (`ghp_…`) | Chat | **High** — repository write | **Owner action** — still valid on 2026-11-30 |
| Cloudflare API tokens (`cfut_…`, `cfat_…`) | Chat | High | **Owner action** — both fail verification (2026-11-30); confirm deletion in the dashboard |
| R2 access key ID + secret | Chat | Medium | **Owner action** (rejected with 401 earlier, but revoke anyway) |
| Supabase account password | Chat; `credential.md` | **High** | **Owner action** — change it and enable 2FA |
| Staging keys and passwords | Never left `.env.staging` / Worker secrets | — | Staging rotated anyway in the rehearsal (new keys, legacy keys disabled) |

Not exposed: git history (only `.env.example` was ever committed), CI logs, GitHub Actions secrets (there are none), and the staging Worker code. Git config and the remote URL hold no token.

### Rotation checklist

- [x] Production test-account passwords (`E2E_ADMIN_PASSWORD`, `E2E_CUSTOMER_PASSWORD`). New values are only in `.env.local`.
- [x] New production Supabase publishable + secret keys created, verified and **in use** (`rotated_2026_11_30_pub`, `rotated_2026_11_30_srv`)
- [x] New production `FILE_URL_SECRET` and `CRON_SECRET` **in use** (Worker secrets of version `d7defa3b`)
- [x] Staging: new keys, new `FILE_URL_SECRET`/`CRON_SECRET`, legacy keys disabled, old key verified rejected
- [x] **Emergency release executed 2026-11-30**: live version `d7defa3b…` (clean, scanned), new Worker secrets, legacy production keys disabled and verified rejected
- [ ] Supabase → Account → Access Tokens: revoke the token pasted in chat (**still valid on 2026-11-30**); create a new one only if scripted database work is needed
- [ ] GitHub → Settings → Developer settings → Tokens: revoke the pasted token (**still valid on 2026-11-30**). If one is still needed, create a **fine-grained** token for `alimmridha71/sourcecode` only.
- [ ] Cloudflare → My Profile → API Tokens: confirm both pasted tokens are deleted (both **fail verification** on 2026-11-30). For CI, create one "Edit Cloudflare Workers" token and store it **only** as GitHub secret `CLOUDFLARE_API_TOKEN`.
- [ ] Cloudflare → R2 → Manage API tokens: delete the pasted R2 token (the app uses the R2 binding and needs no keys)
- [ ] Supabase account password changed and 2FA enabled; 2FA on GitHub and Cloudflare too
- [ ] `credential.md` (outside the repo) holds plaintext tokens and test-account passwords: move them into a password manager and delete the file
- [x] `.env.local` updated with the new values; `.env.production.pending` deleted

### Controls added after the incident

- Every Cloudflare build (`cf:build`, `deploy`, `preview`, `deploy:staging`, CI) runs `scripts/cf-build-clean.mjs`. It hides all `.env*` files, passes in only `NEXT_PUBLIC_*`, and **fails** if the bundle contains a non-public variable or any known secret value.
- `npm run scan:secrets` scans `.open-next` and `.next`. "Scanning the deployed Worker" in DEPLOYMENT.md scans the live code.
- CI no longer deploys on push. Production deploys need a manual run with the typed confirmation `deploy-production`.

### Added 2026-12-01

**Build guard** (`scripts/cf-build-clean.mjs` + `config/environments.mjs`). A build fails on any of these:
- a `NEXT_PUBLIC_*` name outside the allowlist;
- a missing required value;
- the other environment's Supabase project ref (in the inputs or anywhere in `.open-next`);
- a Supabase **secret** key placed in `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
- an app URL outside the environment's list;
- a secret-key pattern in the public assets.

`.next`/`.open-next` are wiped before every build. This stops cached data from one environment reaching the other, which happened once and was caught.

**Other controls:**
- `scripts/check-worker-secrets.mjs` blocks a deploy when a required Worker secret is missing. It prints names only.
- CI: `permissions: contents: read`. A deploy needs a manual dispatch on `main` with typed confirmation (`deploy-staging` / `deploy-production`) and a GitHub *environment*, so each environment gets its own variables and token.
- `/api/cron/maintenance` requires the `CRON_SECRET` bearer (401 otherwise, verified on staging); an unknown `?job=` gets 400. The cron Worker has no public URL and reaches the app only through a Service Binding. `/api/email/webhook` verifies the Svix signature with a 5-minute window and a constant-time compare (401 otherwise, verified on staging).
- Emails carry no secrets or payment details, only order numbers, amounts and links. The sender must be a verified own domain; free-mail senders are rejected.
- Staging is not indexable: noindex meta plus robots disallow-all.
- Compromised credentials (GitHub PAT, Supabase PAT pasted in chat) are **not used** by any build, deploy or integration. Staging DB work uses the pooler with the staging DB password.


## Go-live checklist

- [x] R2 source bucket has no r2.dev URL and no custom domain (verified 2026-11-30 with wrangler)
- [ ] Apply migration `20261130000008_security_hardening.sql` to the live database, then deploy the patched code **together** (the code expects the new `needs_review` result and `payment_reviews` table)
- [x] `FILE_URL_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` set only as Worker secrets (production live code scanned clean, 2026-11-30)
- [x] Exposed legacy Supabase keys disabled on production and staging
- [ ] Supabase Auth: email confirmation on, Site URL and redirect URLs set to the production domain
- [ ] Remove test accounts (`customer.test@…`, `admin.test@…`), test coupon, test ZIPs and DEMO products/reviews
- [ ] Owner-only revocations from the rotation checklist above (GitHub, Supabase personal token, Cloudflare tokens, R2 keys, account password + 2FA)
- [ ] Custom domain on the Cloudflare account; then update `NEXT_PUBLIC_APP_URL`, Supabase Auth URLs and gateway callback URLs
- [ ] CI: GitHub secret `CLOUDFLARE_API_TOKEN` and repository variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`
- [ ] Payment gateway **sandbox** round trips passed on staging before any live credentials are added
- [ ] Payment gateways: live credentials, `SSLCOMMERZ_SANDBOX=false`, `BKASH_SANDBOX=false`, live Stripe webhook secret; one real low-value transaction per gateway, then refund
- [ ] `ADMIN_NOTIFICATION_EMAIL` set, so payment-review emails reach you
- [ ] Daily scheduler for `/api/cron/maintenance`
- [ ] Resend domain verified (SPF/DKIM); Supabase SMTP set to Resend
- [ ] Cloudflare WAF / Bot Fight Mode on the zone; Supabase backups enabled
- [ ] Legal pages reviewed by the business owner

## Residual risks

- **Production Worker secrets: resolved** (emergency release 2026-11-30). Remaining incident work is owner-only credential revocation (GitHub, Supabase personal token, Cloudflare tokens, R2 keys, account passwords).
- **Old Worker versions remain in Cloudflare's version history.** `abc47ade-…` (old code with bundled secrets) and `ded1fc23-…` (old Worker secrets) are still listed. Their secrets are rotated or revoked, so they are harmless **as long as the legacy Supabase keys stay disabled**. Never roll back to them (see `EMERGENCY_RELEASE.md` → Rollback).
- **Re-enabling the legacy Supabase keys would revive the exposed service-role key** (full database access, bypassing RLS). It is a single switch in Supabase; keep it off.
- **Production does not have the marketplace hardening yet** (strict CSP, review lockdown, payment review queue, rate-limit fallback). It ships with the marketplace release.

- **CSP styles** still allow `unsafe-inline` (React style attributes cannot carry a nonce).
- **Cloudflare rate limiter is approximate** (per location, eventually consistent): under a burst during a DB-limiter outage, ~29 of 90 requests passed before it closed.
- **Payment review queue needs a human.** Exceptional payments are held, not refunded automatically; the admin must refund them in the provider dashboard and close the item.
- **Account deletion is a request flow**; order records are retained.
