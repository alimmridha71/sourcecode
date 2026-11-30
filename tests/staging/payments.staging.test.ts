import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { VerifiedPayment } from "@/lib/payments/types";

/**
 * Payment edge cases on the STAGING database (real Postgres, real RLS/functions, real app code).
 *
 * NOT a gateway sandbox test: the provider's server-to-server verification answer is simulated
 * (a VerifiedPayment object, exactly what verifySslcommerz / bKash / Stripe return). Everything
 * after that — finalizePayment(), mark_order_paid(), the review queue, refunds — is the real code
 * against the real staging database. Concurrency tests use separate HTTP connections.
 */
vi.mock("@/lib/email/send", () => ({ safeSend: vi.fn(async () => undefined) }));

const { finalizePayment } = await import("@/lib/payments/service");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const customer = process.env.STAGING_CUSTOMER2_ID!;
const run = Date.now().toString(36);
let productId = "";

async function newOrder(total: number, provider = "sslcommerz", currency: "BDT" | "USD" = "BDT") {
  const { data: o, error } = await db
    .from("orders")
    .insert({ user_id: customer, customer_name: "Staging Test", customer_email: process.env.STAGING_CUSTOMER2_EMAIL!, currency, subtotal: total, total, payment_method: provider, idempotency_key: `stg-${run}-${Math.random()}` })
    .select("id, order_number")
    .single();
  if (error) throw error;
  await db.from("order_items").insert({ order_id: o.id, product_id: productId, title: "Staging item", unit_price: total, line_total: total });
  const { data: p } = await db.from("payments").insert({ order_id: o.id, provider, amount: total, currency, status: "pending" }).select("id").single();
  return { orderId: o.id as string, paymentId: p!.id as string };
}
const verified = (paymentRef: string, amount: number, over: Partial<VerifiedPayment> = {}): VerifiedPayment => ({
  status: "succeeded", paymentRef, txnId: `TXN-${paymentRef.slice(0, 8)}`, amount, currency: "BDT", raw: { simulated: true }, ...over,
});
const entitlements = async (orderId: string) => (await db.from("entitlements").select("id, status").eq("order_id", orderId)).data ?? [];
const queue = async (orderId: string) => (await db.from("payment_reviews").select("reason, seen_count").eq("order_id", orderId)).data ?? [];
const orderStatus = async (orderId: string) => (await db.from("orders").select("status").eq("id", orderId).single()).data!.status;

beforeAll(async () => {
  // A product the staging customer doesn't own yet; clear their previous runs' grants for it.
  productId = (await db.from("products").select("id").eq("slug", "demo-nova-ui-kit").single()).data!.id;
  await db.from("entitlements").delete().eq("user_id", customer).eq("product_id", productId);
});

describe("payments on staging (simulated provider verification, real DB + app code)", () => {
  it("successful payment → paid, entitlement created once; duplicate callbacks change nothing", async () => {
    const o = await newOrder(2000);
    expect((await finalizePayment("sslcommerz", verified(o.paymentId, 2000), `val:${run}-1`)).status).toBe("paid");
    // same event again, and a different event id for the same payment (IPN + redirect)
    expect((await finalizePayment("sslcommerz", verified(o.paymentId, 2000), `val:${run}-1`)).status).toBe("already_paid");
    expect((await finalizePayment("sslcommerz", verified(o.paymentId, 2000), `ipn:${run}-1`)).status).toBe("already_paid");
    expect(await entitlements(o.orderId)).toHaveLength(1);
    expect((await db.from("invoices").select("id").eq("order_id", o.orderId)).data).toHaveLength(1);
    ids.paid = o;
  });

  it("five concurrent callbacks for one payment → still exactly one entitlement and one invoice", async () => {
    await db.from("entitlements").delete().eq("user_id", customer).eq("product_id", productId);
    const o = await newOrder(2000, "bkash");
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => finalizePayment("bkash", verified(o.paymentId, 2000), `bkash:${run}-c${i}`)));
    expect(results.filter((r) => r.status === "paid")).toHaveLength(1);
    expect(results.filter((r) => r.status === "already_paid")).toHaveLength(4);
    expect(await entitlements(o.orderId)).toHaveLength(1);
    expect((await db.from("invoices").select("id").eq("order_id", o.orderId)).data).toHaveLength(1);
    ids.concurrent = o;
  });

  it("failed payment → order failed, no entitlement", async () => {
    const o = await newOrder(2000);
    expect((await finalizePayment("sslcommerz", verified(o.paymentId, 2000, { status: "failed" }), `val:${run}-f`)).status).toBe("failed");
    expect(await orderStatus(o.orderId)).toBe("failed");
    expect(await entitlements(o.orderId)).toHaveLength(0);
  });

  it("late payment for a cancelled order → held for review, no entitlement", async () => {
    const o = await newOrder(2000, "stripe");
    await db.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", o.orderId);
    const r = await finalizePayment("stripe", verified(o.paymentId, 2000), `evt_${run}_late`);
    expect(r).toMatchObject({ status: "needs_review", reason: "late_payment_cancelled_order" });
    expect(await orderStatus(o.orderId)).toBe("cancelled");
    expect(await entitlements(o.orderId)).toHaveLength(0);
    expect(await queue(o.orderId)).toEqual([{ reason: "late_payment_cancelled_order", seen_count: 1 }]);
  });

  it("amount mismatch and currency mismatch → rejected and queued, no entitlement", async () => {
    const a = await newOrder(2000);
    expect((await finalizePayment("sslcommerz", verified(a.paymentId, 200), `val:${run}-amt`)).status).toBe("rejected");
    expect(await queue(a.orderId)).toEqual([{ reason: "amount_mismatch", seen_count: 1 }]);
    const c = await newOrder(2000);
    expect((await finalizePayment("sslcommerz", verified(c.paymentId, 2000, { currency: "USD" }), `val:${run}-cur`)).status).toBe("rejected");
    expect(await queue(c.orderId)).toEqual([{ reason: "currency_mismatch", seen_count: 1 }]);
    expect([...(await entitlements(a.orderId)), ...(await entitlements(c.orderId))]).toHaveLength(0);
    expect(await orderStatus(a.orderId)).toBe("pending");
  });

  it("a second, different payment for an already paid order → queued as duplicate_payment", async () => {
    const before = (await entitlements(ids.paid.orderId)).length;
    const { data: p2 } = await db.from("payments").insert({ order_id: ids.paid.orderId, provider: "sslcommerz", amount: 2000, currency: "BDT", status: "pending" }).select("id").single();
    const r = await finalizePayment("sslcommerz", verified(p2!.id, 2000), `val:${run}-dup2`);
    expect(r).toMatchObject({ status: "needs_review", reason: "duplicate_payment" });
    expect(await entitlements(ids.paid.orderId)).toHaveLength(before); // nothing new granted
    expect(await queue(ids.paid.orderId)).toEqual([{ reason: "duplicate_payment", seen_count: 1 }]);
  });

  it("partial refunds, and two concurrent refund requests can't over-refund", async () => {
    const id = ids.concurrent.orderId;
    const first = await db.rpc("mark_order_refunded", { p_order_id: id, p_amount: 500, p_actor: null, p_reason: "staging partial" });
    expect(first.error).toBeNull();
    expect(await orderStatus(id)).toBe("partially_refunded");
    expect((await entitlements(id))[0].status).toBe("active");
    // 1500 left; two admins each try to refund 1000 at the same moment (separate connections).
    const both = await Promise.all([1, 2].map((i) => db.rpc("mark_order_refunded", { p_order_id: id, p_amount: 1000, p_actor: null, p_reason: `race ${i}` })));
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    expect(both.filter((r) => r.error?.message.includes("refund_exceeds_remaining"))).toHaveLength(1);
    const pay = (await db.from("payments").select("refunded_amount").eq("order_id", id).eq("status", "succeeded").single()).data;
    expect(Number(pay!.refunded_amount)).toBe(1500);
    const rest = await db.rpc("mark_order_refunded", { p_order_id: id, p_amount: 500, p_actor: null, p_reason: "rest" });
    expect(rest.error).toBeNull();
    expect(await orderStatus(id)).toBe("refunded");
    expect((await entitlements(id))[0].status).toBe("revoked");
  });

  it("the unchecked function can't be called through the API, even with the service key", async () => {
    const r = await db.rpc("mark_order_paid_unchecked" as never, {} as never);
    expect(r.error).not.toBeNull();
  });
});

const ids: Record<string, { orderId: string; paymentId: string }> = {};
