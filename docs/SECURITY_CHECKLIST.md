# Security checklist

## Implemented controls

| Area | Control | Where |
| --- | --- | --- |
| Secrets | All credentials come from env vars / Cloudflare secrets; none are hard-coded. Only `NEXT_PUBLIC_*` reach the browser. `.env*` is git-ignored. | `src/lib/env.ts`, `.env.example` |
| Env validation | Zod-validated server env; integrations report "not configured" instead of failing silently | `src/lib/env.ts` |
| Service role | Service-role client is `server-only`, used only after server-side authorization | `src/lib/supabase/admin.ts` |
| RLS | Enabled on all 39 tables; customers read only their own rows; catalogue drafts hidden | `supabase/migrations/*_rls.sql` |
| Privilege escalation | Roles in `user_roles`; only super admins can change roles (never their own); signup ignores role metadata; column-level grants stop status/email edits | migrations + `tests/db/rls.test.ts` |
| Server-side authz | `requireAdmin` / `assertAdmin` read the role from the DB on every request; suspended users lose access | `src/lib/auth/session.ts` |
| Route protection | Proxy redirects `/account` and `/admin` without a session; layouts re-check server-side | `src/proxy.ts`, layouts |
| Prices | Totals computed on the server from DB prices; checkout schema has no price fields | `src/lib/pricing.ts`, `src/actions/checkout.ts` |
| Payments | Provider verification + amount/currency/reference match; transactional, idempotent `mark_order_paid`; unique payment events; risk-flagged SSLCommerz txns held | `src/lib/payments/*` |
| Webhooks | Stripe signature verified (Web Crypto); unsigned or tampered payloads → 400 | `api/payments/stripe/webhook` |
| Downloads | Private bucket; entitlement/membership/limit/suspension checks; atomic `consume_download` with row lock; 5-minute signed URLs; `no-store` headers; audit log | `api/downloads`, `lib/downloads.ts` |
| Uploads | Extension allow-list, size caps, sanitized names, presigned PUT bound to content-type/length, HEAD size check, magic-byte sniffing | `lib/cloudflare/files.ts`, `actions/admin/uploads.ts` |
| CSRF | Server Actions verify Origin (Next.js); cookie-auth POST route handlers check Origin / Sec-Fetch-Site | `lib/security/request.ts` |
| XSS | No `dangerouslySetInnerHTML` for user/admin content (plain-text renderer); JSON-LD escapes `<`; URL fields reject `javascript:` | `components/ui/text-content.tsx` |
| SQL injection | Parameterized PostgREST/RPC calls only; LIKE/filter input escaped | `lib/data/catalog.ts` |
| Rate limiting | Postgres-backed limits for login, register, reset, checkout, coupons, downloads, search, newsletter, support, license API | `lib/security/rate-limit.ts` |
| Open redirects | `safeRedirectPath` for all `next` params | `lib/utils.ts` |
| Audit logging | Admin mutations, manual payments, refunds, role changes, verification mismatches, exports | `lib/security/audit.ts`, SQL functions |
| Headers | nosniff, frame-options, referrer-policy, permissions-policy, HSTS; `X-Powered-By` removed | `next.config.ts` |
| Cookies | Supabase SSR cookies; cart cookies httpOnly + SameSite=Lax + Secure in production | `lib/commerce/cart.ts` |
| Enumeration | Registration and password reset don't reveal whether an email exists; license API returns the same response for unknown keys | auth actions, `api/licenses` |
| CSV injection | Newsletter export escapes formula prefixes | `api/admin/newsletter-export` |

## Go-live checklist

- [ ] The R2 source bucket has **no** public access and no r2.dev URL
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is set only as a Worker secret
- [ ] Supabase Auth: email confirmation on, Site URL and redirect URLs restricted to your domain
- [ ] First super admin created; no test admin accounts left
- [ ] DEMO products removed or replaced; DEMO reviews deleted
- [ ] `SSLCOMMERZ_SANDBOX=false`, `BKASH_SANDBOX=false`, live Stripe keys, live webhook secret
- [ ] One real low-value transaction per gateway, then refunded
- [ ] `CRON_SECRET` set (long random value) and the daily scheduler configured
- [ ] Resend domain verified (SPF/DKIM); Supabase SMTP set to Resend
- [ ] Legal pages (Terms, Privacy, Refund, Download policy) reviewed by the business owner
- [ ] Cloudflare WAF / Bot Fight Mode enabled on the zone
- [ ] Supabase point-in-time recovery or regular backups enabled

## Residual risks and notes

- **Rate limiting fails open** if the database is unreachable. Login and download attempts are still bounded by Supabase Auth's own limits and by entitlement checks.
- **No Content-Security-Policy yet.** Add one after deciding on third-party scripts (payment pages are full redirects, so a strict CSP is feasible).
- **Account deletion is a request flow:** an admin processes it, and order records are retained.
