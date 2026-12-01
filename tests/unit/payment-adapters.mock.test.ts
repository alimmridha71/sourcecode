import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * MOCK TESTS — provider HTTP APIs are SIMULATED with canned responses shaped like the providers'
 * documented responses. They verify OUR adapter code (requests we send, how we parse answers,
 * that callbacks trust only server-to-server verification). They are NOT sandbox tests and prove
 * nothing about the live provider APIs. Real sandbox tests need credentials (see docs/PAYMENT_SETUP.md).
 */
const env: Record<string, string | undefined> = {};
vi.mock("@/lib/env", () => ({
  getServerEnv: () => env,
  integrationStatus: () => ({
    sslcommerz: Boolean(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD),
    bkash: Boolean(env.BKASH_APP_KEY && env.BKASH_APP_SECRET && env.BKASH_USERNAME && env.BKASH_PASSWORD),
    stripe: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET),
  }),
  appUrl: () => "https://shop.test",
}));

type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
let responder: (url: string, init?: RequestInit) => unknown = () => ({});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  calls = [];
  for (const k of Object.keys(env)) delete env[k];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    const r = responder(url, init);
    return r instanceof Response ? r : json(r);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const input = { paymentId: "pay-123", orderId: "ord-1", orderNumber: "SH-1", amount: 1800, currency: "BDT" as const, customer: { name: "Rahim", email: "r@example.com", phone: "01711111111" }, description: "ShopNest", appUrl: "https://shop.test" };

describe("MOCK SSLCommerz adapter", () => {
  beforeEach(() => Object.assign(env, { SSLCOMMERZ_STORE_ID: "store_x", SSLCOMMERZ_STORE_PASSWORD: "pw_x", SSLCOMMERZ_SANDBOX: "true" }));

  it("initiate: posts to the SANDBOX gateway with our payment id, exact amount and callback URLs", async () => {
    responder = () => ({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/pay/abc", sessionkey: "SK1" });
    const { sslcommerz } = await import("@/lib/payments/sslcommerz");
    const r = await sslcommerz.initiate(input);
    expect(calls[0].url).toBe("https://sandbox.sslcommerz.com/gwprocess/v4/api.php");
    const body = new URLSearchParams(String(calls[0].init?.body));
    expect(body.get("tran_id")).toBe("pay-123");
    expect(body.get("total_amount")).toBe("1800.00");
    expect(body.get("currency")).toBe("BDT");
    expect(body.get("success_url")).toBe("https://shop.test/api/payments/sslcommerz/success");
    expect(body.get("ipn_url")).toBe("https://shop.test/api/payments/sslcommerz/ipn");
    expect(r).toMatchObject({ redirectUrl: "https://sandbox.sslcommerz.com/pay/abc", sessionId: "SK1" });
  });
  it("initiate: uses the LIVE gateway only when SSLCOMMERZ_SANDBOX=false", async () => {
    env.SSLCOMMERZ_SANDBOX = "false";
    responder = () => ({ status: "SUCCESS", GatewayPageURL: "https://securepay.sslcommerz.com/pay/x", sessionkey: "SK2" });
    const { sslcommerz } = await import("@/lib/payments/sslcommerz");
    await sslcommerz.initiate(input);
    expect(calls[0].url.startsWith("https://securepay.sslcommerz.com/")).toBe(true);
  });
  it("initiate: a FAILED answer throws (no redirect to a missing page)", async () => {
    responder = () => ({ status: "FAILED", failedreason: "Store Credential Error" });
    const { sslcommerz } = await import("@/lib/payments/sslcommerz");
    await expect(sslcommerz.initiate(input)).rejects.toThrow(/Store Credential Error/);
  });
  it("verify: VALID → succeeded with our reference, bank txn id, amount and currency from the validation API", async () => {
    responder = () => ({ status: "VALID", tran_id: "pay-123", val_id: "V1", bank_tran_id: "B1", amount: "1800.00", currency_type: "BDT", currency_amount: "1800.00", risk_level: "0" });
    const { verifySslcommerz } = await import("@/lib/payments/sslcommerz");
    const v = await verifySslcommerz("V1");
    expect(calls[0].url).toMatch(/^https:\/\/sandbox\.sslcommerz\.com\/validator\/api\/validationserverAPI\.php\?/);
    expect(new URL(calls[0].url).searchParams.get("val_id")).toBe("V1");
    expect(v).toMatchObject({ status: "succeeded", paymentRef: "pay-123", txnId: "B1", amount: 1800, currency: "BDT" });
  });
  it("verify: risk-flagged → pending (held for review, never auto-fulfilled)", async () => {
    responder = () => ({ status: "VALID", tran_id: "pay-123", bank_tran_id: "B1", currency_amount: "1800.00", currency_type: "BDT", risk_level: "1", risk_title: "Risky" });
    const { verifySslcommerz } = await import("@/lib/payments/sslcommerz");
    expect((await verifySslcommerz("V1")).status).toBe("pending");
  });
  it("verify: INVALID or garbage → failed", async () => {
    const { verifySslcommerz } = await import("@/lib/payments/sslcommerz");
    responder = () => ({ status: "INVALID_TRANSACTION" });
    expect((await verifySslcommerz("V1")).status).toBe("failed");
    responder = () => new Response("<html>oops</html>", { status: 500 });
    expect((await verifySslcommerz("V1")).status).toBe("failed");
  });
  it("USD order: amount comes from currency_amount (USD), not the BDT amount", async () => {
    responder = () => ({ status: "VALID", tran_id: "pay-9", bank_tran_id: "B9", amount: "1830.00", currency: "BDT", currency_type: "USD", currency_amount: "15.00", risk_level: "0" });
    const { verifySslcommerz } = await import("@/lib/payments/sslcommerz");
    expect(await verifySslcommerz("V9")).toMatchObject({ amount: 15, currency: "USD" });
  });
});

describe("MOCK bKash adapter", () => {
  beforeEach(async () => {
    Object.assign(env, { BKASH_APP_KEY: "app_x", BKASH_APP_SECRET: "sec_x", BKASH_USERNAME: "user_x", BKASH_PASSWORD: "pw_x", BKASH_SANDBOX: "true" });
    vi.resetModules(); // fresh token cache per test
  });
  const responses = (map: Record<string, unknown>) => (url: string) => map[Object.keys(map).find((k) => url.endsWith(k))!] ?? {};

  it("initiate: grants a token, then creates a BDT payment with our payment id as merchantInvoiceNumber", async () => {
    responder = responses({ "/token/grant": { id_token: "TOK", expires_in: 3600 }, "/create": { statusCode: "0000", paymentID: "P1", bkashURL: "https://sandbox.bka.sh/pay/P1" } });
    const { bkash } = await import("@/lib/payments/bkash");
    const r = await bkash.initiate(input);
    expect(calls.map((c) => c.url)).toEqual([
      "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout/token/grant",
      "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout/create",
    ]);
    const body = JSON.parse(String(calls[1].init?.body));
    expect(body).toMatchObject({ amount: "1800.00", currency: "BDT", merchantInvoiceNumber: "pay-123", intent: "sale", callbackURL: "https://shop.test/api/payments/bkash/callback" });
    expect((calls[1].init?.headers as Record<string, string>).Authorization).toBe("TOK");
    expect(r).toMatchObject({ sessionId: "P1", redirectUrl: "https://sandbox.bka.sh/pay/P1" });
  });
  it("initiate: refuses non-BDT and a failed create", async () => {
    const { bkash } = await import("@/lib/payments/bkash");
    await expect(bkash.initiate({ ...input, currency: "USD" as never })).rejects.toThrow(/BDT/);
    responder = responses({ "/token/grant": { id_token: "TOK" }, "/create": { statusCode: "2001", statusMessage: "Invalid App Key" } });
    await expect(bkash.initiate(input)).rejects.toThrow(/Invalid App Key/);
  });
  it("reuses the granted token across calls", async () => {
    responder = responses({ "/token/grant": { id_token: "TOK", expires_in: 3600 }, "/payment/status": { transactionStatus: "Initiated", merchantInvoiceNumber: "pay-123", amount: "1800.00" } });
    const { queryBkash } = await import("@/lib/payments/bkash");
    await queryBkash("P1");
    await queryBkash("P1");
    expect(calls.filter((c) => c.url.endsWith("/token/grant"))).toHaveLength(1);
  });
  it("execute: Completed → succeeded with trxID, amount and our reference", async () => {
    responder = responses({ "/token/grant": { id_token: "TOK" }, "/execute": { transactionStatus: "Completed", trxID: "TRX1", amount: "1800.00", currency: "BDT", merchantInvoiceNumber: "pay-123" } });
    const { executeAndVerifyBkash } = await import("@/lib/payments/bkash");
    expect(await executeAndVerifyBkash("P1")).toMatchObject({ status: "succeeded", txnId: "TRX1", amount: 1800, currency: "BDT", paymentRef: "pay-123" });
  });
  it("execute fails (e.g. already executed) → falls back to the status query", async () => {
    responder = responses({ "/token/grant": { id_token: "TOK" }, "/execute": { statusCode: "2056", statusMessage: "Duplicate" }, "/payment/status": { transactionStatus: "Completed", trxID: "TRX1", amount: "1800.00", merchantInvoiceNumber: "pay-123" } });
    const { executeAndVerifyBkash } = await import("@/lib/payments/bkash");
    expect((await executeAndVerifyBkash("P1")).status).toBe("succeeded");
    expect(calls.some((c) => c.url.endsWith("/payment/status"))).toBe(true);
  });
  it("Initiated → pending; anything else → failed", async () => {
    const { queryBkash } = await import("@/lib/payments/bkash");
    responder = responses({ "/token/grant": { id_token: "TOK" }, "/payment/status": { transactionStatus: "Initiated" } });
    expect((await queryBkash("P1")).status).toBe("pending");
    responder = responses({ "/token/grant": { id_token: "TOK" }, "/payment/status": { transactionStatus: "Failed" } });
    expect((await queryBkash("P1")).status).toBe("failed");
  });
  it("not configured → clear error, no network call", async () => {
    for (const k of ["BKASH_APP_KEY", "BKASH_APP_SECRET", "BKASH_USERNAME", "BKASH_PASSWORD"]) delete env[k];
    const { queryBkash } = await import("@/lib/payments/bkash");
    await expect(queryBkash("P1")).rejects.toThrow(/not configured/);
    expect(calls).toHaveLength(0);
  });
});

describe("MOCK Stripe adapter", () => {
  beforeEach(() => {
    Object.assign(env, { STRIPE_SECRET_KEY: "sk_test_mock", STRIPE_WEBHOOK_SECRET: "whsec_mock" });
    vi.resetModules();
  });
  it("initiate: creates a USD Checkout Session in cents with our payment id and an idempotency key", async () => {
    responder = () => ({ id: "cs_test_1", object: "checkout.session", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    const { stripe } = await import("@/lib/payments/stripe");
    const r = await stripe.initiate({ ...input, currency: "USD", amount: 14.99 });
    expect(calls[0].url).toBe("https://api.stripe.com/v1/checkout/sessions");
    const body = new URLSearchParams(String(calls[0].init?.body));
    expect(body.get("client_reference_id")).toBe("pay-123");
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("1499");
    expect(body.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(body.get("metadata[payment_id]")).toBe("pay-123");
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get("idempotency-key")).toBe("checkout-pay-123");
    expect(r).toMatchObject({ sessionId: "cs_test_1" });
  });
  it("initiate: refuses BDT (Stripe is configured for USD)", async () => {
    const { stripe } = await import("@/lib/payments/stripe");
    await expect(stripe.initiate(input)).rejects.toThrow(/USD/);
  });
  it("verify: paid → succeeded with amount in major units; unpaid → pending; expired → cancelled", async () => {
    const { verifyStripeSession } = await import("@/lib/payments/stripe");
    responder = () => ({ id: "cs_1", object: "checkout.session", payment_status: "paid", status: "complete", amount_total: 1499, currency: "usd", payment_intent: "pi_1", metadata: { payment_id: "pay-123" } });
    expect(await verifyStripeSession("cs_1")).toMatchObject({ status: "succeeded", amount: 14.99, currency: "USD", txnId: "pi_1", paymentRef: "pay-123" });
    responder = () => ({ id: "cs_1", object: "checkout.session", payment_status: "unpaid", status: "open", amount_total: 1499, currency: "usd", metadata: { payment_id: "pay-123" } });
    expect((await verifyStripeSession("cs_1")).status).toBe("pending");
    responder = () => ({ id: "cs_1", object: "checkout.session", payment_status: "unpaid", status: "expired", amount_total: 1499, currency: "usd", metadata: {} });
    expect((await verifyStripeSession("cs_1")).status).toBe("cancelled");
  });
});

describe("MOCK callback routes trust only server-to-server verification", () => {
  it("SSLCommerz success callback: forged form fields (status/amount) are ignored; only val_id is used", async () => {
    vi.resetModules();
    const verify = vi.fn(async () => ({ status: "failed", paymentRef: null, txnId: null, amount: 0, currency: "", raw: {} }));
    const finalize = vi.fn(async () => ({ status: "rejected", orderNumber: null }));
    vi.doMock("@/lib/payments/sslcommerz", () => ({ verifySslcommerz: verify }));
    vi.doMock("@/lib/payments/service", () => ({ finalizePayment: finalize }));
    vi.doMock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }));
    const { POST } = await import("@/app/api/payments/sslcommerz/[action]/route");
    const form = new URLSearchParams({ val_id: "V-REAL", status: "VALID", amount: "1800.00", tran_id: "pay-123", currency: "BDT" });
    const res = await POST(new NextRequest("https://shop.test/api/payments/sslcommerz/success", { method: "POST", body: form, headers: { "Content-Type": "application/x-www-form-urlencoded" } }), { params: Promise.resolve({ action: "success" }) });
    expect(verify).toHaveBeenCalledWith("V-REAL");
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(res.headers.get("location")).not.toMatch(/status=paid/);
    vi.doUnmock("@/lib/payments/sslcommerz");
    vi.doUnmock("@/lib/payments/service");
    vi.doUnmock("@/lib/supabase/admin");
  });
  it("SSLCommerz: unknown action → 404, nothing verified", async () => {
    vi.resetModules();
    const { POST } = await import("@/app/api/payments/sslcommerz/[action]/route");
    const res = await POST(new NextRequest("https://shop.test/api/payments/sslcommerz/hack", { method: "POST", body: new URLSearchParams({ val_id: "x" }) }), { params: Promise.resolve({ action: "hack" }) });
    expect(res.status).toBe(404);
  });
});
