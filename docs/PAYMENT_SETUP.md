# Payment configuration

> **Status (2026-12-01):**
> - **Implemented:** SSLCommerz, bKash Tokenized, Stripe Checkout + webhook, manual bKash/Nagad.
> - **Automated tests:** passed (unit, DB and staging payment-flow tests).
> - **Mock tests:** passed (19 adapter tests in `tests/unit/payment-adapters.mock.test.ts`, clearly labelled MOCK: provider answers are simulated).
> - **Real sandbox tests:** **not run**, because no sandbox credentials are configured on staging.
> - **Live:** not configured. Manual bKash/Nagad is verified end-to-end on staging.
>
> **Credentials needed for the sandbox tests** (set on staging with `npx wrangler secret put NAME --env staging`, never in files):
> - `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` (+ var `SSLCOMMERZ_SANDBOX=true`)
> - `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` (+ `BKASH_SANDBOX=true`)
> - `STRIPE_SECRET_KEY` (`sk_test_…`), `STRIPE_WEBHOOK_SECRET` (from a test-mode webhook pointing at `https://sourcehub-staging.flixbangla.workers.dev/api/payments/stripe/webhook`)
>
> **Nagad:** the direct Nagad merchant API is **not implemented**. It needs an approved merchant account with RSA key pairs. Nagad is supported through SSLCommerz and as a manual TrxID payment.

Every gateway follows the same flow, and none of them ever marks an order paid because the browser arrived at a "success" page:

1. **Checkout.** The server prices the cart from the database, creates a **pending** order with a unique `idempotency_key`, and creates a `payments` row.
2. **Initiation.** The server calls the provider and stores its session id, then redirects the customer to the provider.
3. **Return.** The provider sends the customer back to a callback, or calls a webhook/IPN.
4. **Verification.** The server asks the provider directly what happened (validation API, execute/status API, or retrieving the session).
5. **Matching.** `finalizePayment()` checks that the provider's reference equals our payment id and that the **amount** and **currency** match exactly. Any mismatch is rejected and written to the audit log.
6. **Recording.** `mark_order_paid()` is a single transaction with a row lock. It marks the payment and order, grants entitlements and licenses, counts the coupon redemption, activates any membership and creates the invoice. Calling it again for the same order returns `already_paid`, so duplicate callbacks are harmless.
7. **Notification.** Confirmation and "downloads ready" emails are sent.

Each provider event is stored in `payment_events` with a unique `(provider, event_id)`, which gives replay protection.

A gateway appears at checkout only when **both** are true:

- its credentials are set, and
- it is switched on in **Admin → Settings → Payment methods**.

If no gateway qualifies, checkout shows a clear "payments not available" message.

## SSLCommerz (cards, bKash, Nagad, Rocket, internet banking)

1. Get a sandbox store at developer.sslcommerz.com, or live credentials from SSLCommerz.
2. Set `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD`, and `SSLCOMMERZ_SANDBOX=true` for the sandbox.
3. The callback URLs are sent with every session automatically, so nothing needs to be registered:
   - `POST {APP_URL}/api/payments/sslcommerz/success`
   - `POST {APP_URL}/api/payments/sslcommerz/fail`
   - `POST {APP_URL}/api/payments/sslcommerz/cancel`
   - `POST {APP_URL}/api/payments/sslcommerz/ipn` (IPN)
4. Verification uses `validationserverAPI.php` with the `val_id`. Transactions that SSLCommerz flags with `risk_level = 1` are **held** for manual review rather than fulfilled automatically.
5. Refunds go through `merchantTransIDvalidationAPI.php` (refund mode), started from Admin → Orders → Refund.
6. Admins can re-check any SSLCommerz payment by `tran_id` from the order page.

## bKash (Tokenized Checkout)

1. Get sandbox credentials from the bKash developer portal (app key, app secret, username, password).
2. Set `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME` and `BKASH_PASSWORD`, and `BKASH_SANDBOX=true` for the sandbox.
3. The callback URL `GET {APP_URL}/api/payments/bkash/callback` is sent with every payment.
4. How it works:
   - **Token:** a grant token is fetched and cached per isolate.
   - **Create:** `create` is called with `merchantInvoiceNumber = payment id`.
   - **Callback:** on return, the server calls `execute`, then falls back to `payment/status`.
   - **Result:** the order is paid only when the response shows `transactionStatus = Completed` and the amount matches.
5. Refunds use `payment/refund` from the admin order page.
6. bKash merchant production access requires the bKash approval process. Run their sandbox test cases before you go live.

## Stripe (international cards, charged in USD)

1. Set `STRIPE_SECRET_KEY` (use `sk_test_...` while testing).
2. Create a webhook endpoint:
   - **Dashboard → Developers → Webhooks → Add endpoint:** `{APP_URL}/api/payments/stripe/webhook`
   - **Events:** `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`
   - Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. To test locally, forward events and use the printed `whsec_...` value:

   ```bash
   stripe listen --forward-to localhost:3000/api/payments/stripe/webhook
   ```

4. Amounts are converted from BDT using **Admin → Settings → Currency → usd_rate**. The order stores the exact USD amount that was charged.
5. Webhook signatures are checked with Web Crypto (`constructEventAsync` + `createSubtleCryptoProvider`), which works on Workers. Unit tests cover valid, tampered and wrong-secret signatures.

## Nagad and Rocket

- **Nagad (direct API): disabled in this build.** Nagad's merchant API needs RSA-encrypted, signed payloads with keys issued during onboarding, plus IP whitelisting. That cannot be built and tested without real merchant credentials, so the adapter (`src/lib/payments/nagad.ts`) reports itself as unavailable instead of pretending to work. Customers can pay with **Nagad through SSLCommerz** today. To add a direct integration, implement `initiate` and verification in that adapter following Nagad's merchant documentation, then remove the `isConfigured: () => false` guard.
- **Rocket** has no public merchant checkout API. It is supported through SSLCommerz.

## Manual confirmation (bank transfer, etc.)

In **Admin → Orders → (order) → Manual payment confirmation**, you must:

- give a reference
- give a written explanation of how the payment was verified
- tick a confirmation checkbox

This creates a `manual` payment record and runs the same `mark_order_paid()` function with your admin id. It also writes an `order.manual_payment_confirmed` audit entry.

## Sandbox checklist (staging)

**Status (2026-12-01): not run.** No sandbox credentials exist on staging, in `.env.staging` or in `.env.local`. The automated suite reports these tests as **skipped**, never as passed.

1. Get sandbox credentials from each provider's developer portal (owner account).
2. Put them in two places on staging. Never use live keys here; the suite refuses to run against a live endpoint or a live Stripe key.
   - The Worker: `npx wrangler secret put SSLCOMMERZ_STORE_ID --env staging`, and so on for each credential.
   - `.env.staging` (git-ignored), for the server-side test suite.
3. Run the automated server-side round trips:
   ```bash
   npx vitest run -c vitest.staging.config.ts tests/staging/gateway-sandbox.staging.test.ts
   ```
   For each gateway with credentials, this:
   - creates a real sandbox session;
   - checks that an unpaid session never verifies as succeeded;
   - rejects forged input (Stripe: a forged webhook signature).
4. Do the manual part in the browser on https://sourcehub-staging.flixbangla.workers.dev, using the provider's sandbox card or wallet:
   - **success** → the order becomes paid, with exactly one entitlement, and the download works;
   - **failure** and **cancel** → the order stays unpaid;
   - a **duplicate callback** (reload the return URL) → still one entitlement;
   - a **refund** from Admin → Orders.
5. Stripe also needs a test-mode webhook pointing at `/api/payments/stripe/webhook`; its signing secret goes in `STRIPE_WEBHOOK_SECRET`.

## Testing a gateway end-to-end

1. Use sandbox credentials with `*_SANDBOX=true`.
2. Buy a DEMO product. On the result page the status comes from the database: "Waiting for confirmation" until verification completes, then "Payment verified".
3. Check **Admin → Orders**: the payment row has a provider transaction id and a verified time, and you can see the provider events.
4. Try the failure and cancel paths, then refund from the admin page.
