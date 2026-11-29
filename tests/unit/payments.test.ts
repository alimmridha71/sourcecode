import { describe, expect, it } from "vitest";
import Stripe from "stripe";
import { checkVerifiedPayment } from "@/lib/payments/verify";
import { constructStripeEvent } from "@/lib/payments/stripe";
import type { VerifiedPayment } from "@/lib/payments/types";

const expected = { paymentId: "pay-1", amount: 4500, currency: "BDT" };
const v = (over: Partial<VerifiedPayment> = {}): VerifiedPayment => ({ status: "succeeded", paymentRef: "pay-1", txnId: "T1", amount: 4500, currency: "BDT", raw: {}, ...over });

describe("checkVerifiedPayment", () => {
  it("accepts an exact match", () => expect(checkVerifiedPayment(expected, v())).toEqual({ ok: true }));
  it("rejects unsuccessful payments", () => expect(checkVerifiedPayment(expected, v({ status: "pending" }))).toEqual({ ok: false, reason: "not_successful" }));
  it("rejects a different order reference", () => expect(checkVerifiedPayment(expected, v({ paymentRef: "pay-2" }))).toEqual({ ok: false, reason: "reference_mismatch" }));
  it("rejects a missing reference", () => expect(checkVerifiedPayment(expected, v({ paymentRef: null }))).toEqual({ ok: false, reason: "reference_mismatch" }));
  it("rejects currency mismatch", () => expect(checkVerifiedPayment(expected, v({ currency: "USD" }))).toEqual({ ok: false, reason: "currency_mismatch" }));
  it("rejects underpayment and overpayment", () => {
    expect(checkVerifiedPayment(expected, v({ amount: 4499.99 }))).toEqual({ ok: false, reason: "amount_mismatch" });
    expect(checkVerifiedPayment(expected, v({ amount: 10 }))).toEqual({ ok: false, reason: "amount_mismatch" });
  });
  it("tolerates float representation", () => expect(checkVerifiedPayment({ ...expected, amount: 36.89 }, v({ amount: 36.890000001 }))).toEqual({ ok: true }));
});

describe("Stripe webhook signature verification", () => {
  const secret = "whsec_test_secret_for_unit_tests";
  const payload = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", data: { object: { id: "cs_test_1" } } });

  it("accepts a correctly signed payload", async () => {
    const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret });
    const event = await constructStripeEvent(payload, header);
    expect(event.id).toBe("evt_1");
  });
  it("rejects a tampered payload", async () => {
    const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret });
    await expect(constructStripeEvent(payload.replace("cs_test_1", "cs_test_2"), header)).rejects.toThrow();
  });
  it("rejects a wrong secret and missing header", async () => {
    const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret: "whsec_other" });
    await expect(constructStripeEvent(payload, header)).rejects.toThrow();
    await expect(constructStripeEvent(payload, null)).rejects.toThrow();
  });
});
