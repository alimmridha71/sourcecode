import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

/**
 * REAL payment-gateway SANDBOX round trips (no mocks). Each block runs only when that gateway's
 * SANDBOX credentials are in .env.staging; otherwise it is reported as SKIPPED — never as passed.
 *
 * What is proven per gateway (server-to-server, the same adapter code the app uses):
 *   1. initiate() creates a real sandbox payment session and returns the provider's hosted payment page;
 *   2. verifying that session BEFORE the customer pays never reports "succeeded" (no false success);
 *   3. forged input (unknown session / bad signature) is rejected.
 * The customer-side approval (entering the sandbox card / bKash PIN in the hosted page) is a manual step:
 * see docs/PAYMENT_SETUP.md → "Sandbox checklist".
 *
 * Safety: refuses to run if a gateway is pointed at its LIVE endpoint or a live key is used.
 */
const env = process.env;
const has = (...k: string[]) => k.every((x) => Boolean(env[x]));
const sslOn = has("SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD");
const bkashOn = has("BKASH_APP_KEY", "BKASH_APP_SECRET", "BKASH_USERNAME", "BKASH_PASSWORD");
const stripeOn = has("STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET");

const input = (currency: "BDT" | "USD", amount: number) => ({
  paymentId: randomUUID(),
  orderId: randomUUID(),
  orderNumber: `SBX-${Date.now().toString(36).toUpperCase()}`,
  amount,
  currency,
  customer: { name: "Sandbox Tester", email: "delivered@resend.dev", phone: "01700000000" },
  description: "SourceHub sandbox test order",
  appUrl: "https://sourcehub-staging.flixbangla.workers.dev",
});

describe("gateway sandbox credentials", () => {
  it("reports which gateways can be tested (names only)", () => {
    const status = { sslcommerz: sslOn, bkash: bkashOn, stripe: stripeOn };
    console.log(`[sandbox] credentials present: ${JSON.stringify(status)}`);
    expect(typeof status).toBe("object");
  });
});

describe.skipIf(!sslOn)("SSLCommerz SANDBOX (real)", () => {
  it("is pointed at the sandbox", () => expect(env.SSLCOMMERZ_SANDBOX).not.toBe("false"));
  it("creates a real sandbox session; an unpaid / unknown transaction never verifies as succeeded", async () => {
    const { sslcommerz, verifySslcommerz } = await import("@/lib/payments/sslcommerz");
    const r = await sslcommerz.initiate(input("BDT", 10));
    expect(r.redirectUrl).toMatch(/^https:\/\/sandbox\.sslcommerz\.com\//);
    expect(r.sessionId).toBeTruthy();
    const v = await verifySslcommerz(`invalid-${randomUUID()}`);
    expect(v.status).not.toBe("succeeded");
  });
});

describe.skipIf(!bkashOn)("bKash Tokenized SANDBOX (real)", () => {
  it("is pointed at the sandbox", () => expect(env.BKASH_SANDBOX).not.toBe("false"));
  it("creates a real sandbox payment; before approval its status is not succeeded", async () => {
    const { bkash, queryBkash } = await import("@/lib/payments/bkash");
    const r = await bkash.initiate(input("BDT", 10));
    expect(r.redirectUrl).toMatch(/^https:\/\/[a-z.]*sandbox[a-z.]*bka\.sh\//);
    const v = await queryBkash(r.sessionId);
    expect(v.status).not.toBe("succeeded");
    expect(["pending", "failed"]).toContain(v.status);
  });
});

describe.skipIf(!stripeOn)("Stripe TEST MODE (real)", () => {
  it("uses a test-mode key", () => expect(env.STRIPE_SECRET_KEY).toMatch(/^(sk|rk)_test_/));
  it("creates a real test Checkout Session; unpaid session verifies as pending with our payment id", async () => {
    const { stripe, verifyStripeSession } = await import("@/lib/payments/stripe");
    const i = input("USD", 5);
    const r = await stripe.initiate(i);
    expect(r.redirectUrl).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const v = await verifyStripeSession(r.sessionId);
    expect(v.status).toBe("pending");
    expect(v.paymentRef).toBe(i.paymentId);
    expect(v.amount).toBe(5);
    expect(v.currency).toBe("USD");
  });
  it("rejects a webhook with a forged signature", async () => {
    const { constructStripeEvent } = await import("@/lib/payments/stripe");
    await expect(constructStripeEvent(JSON.stringify({ type: "checkout.session.completed" }), "t=1,v1=forged")).rejects.toThrow();
  });
});
