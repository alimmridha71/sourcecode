import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, getServerEnv } from "@/lib/env";
import { getProvider } from "@/lib/payments/registry";
import { checkVerifiedPayment } from "@/lib/payments/verify";
import { PaymentError, type VerifiedPayment } from "@/lib/payments/types";
import { safeSend } from "@/lib/email/send";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";
import type { Json } from "@/types/database";

/** Creates a payment record for a pending order and asks the provider for a checkout URL. */
export async function startPayment(orderId: string) {
  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("*, order_items(title)").eq("id", orderId).single();
  if (!order) throw new PaymentError("Order not found");
  if (order.status !== "pending" && order.status !== "failed") throw new PaymentError("Order is not payable");

  const provider = getProvider(order.payment_method);
  if (!provider || !provider.isConfigured()) throw new PaymentError("This payment method is not available");
  if (!provider.currencies.includes(order.currency as Currency)) throw new PaymentError("Currency not supported by this payment method");

  const { data: payment, error } = await db
    .from("payments")
    .insert({ order_id: order.id, provider: provider.id, amount: order.total, currency: order.currency, status: "initiated" })
    .select("id")
    .single();
  if (error || !payment) throw new PaymentError("Could not create payment");

  try {
    const res = await provider.initiate({
      paymentId: payment.id,
      orderId: order.id,
      orderNumber: order.order_number,
      amount: Number(order.total),
      currency: order.currency as Currency,
      customer: { name: order.customer_name, email: order.customer_email, phone: order.customer_phone },
      description: `Order ${order.order_number}: ${order.order_items.map((i) => i.title).join(", ")}`.slice(0, 240),
      appUrl: appUrl(),
    });
    await db.from("payments").update({ provider_session_id: res.sessionId, raw_init: res.raw as Json, status: "pending" }).eq("id", payment.id);
    return res.redirectUrl;
  } catch (err) {
    await db.from("payments").update({ status: "failed", failure_reason: err instanceof Error ? err.message.slice(0, 500) : "init failed" }).eq("id", payment.id);
    throw err;
  }
}

/** Records a provider event once; returns false if it was already processed (duplicate callback). */
export async function recordPaymentEvent(provider: string, eventId: string, eventType: string, payload: unknown, paymentId?: string | null) {
  const db = createAdminClient();
  const { data: existing } = await db.from("payment_events").select("id, processed").eq("provider", provider).eq("event_id", eventId).maybeSingle();
  if (existing?.processed) return { duplicate: true, id: existing.id };
  if (existing) return { duplicate: false, id: existing.id };
  const { data, error } = await db
    .from("payment_events")
    .insert({ provider, event_id: eventId, event_type: eventType, payload: (payload ?? {}) as Json, payment_id: paymentId ?? null })
    .select("id")
    .single();
  if (error) {
    // Unique violation => another worker is handling the same event concurrently.
    if (error.code === "23505") return { duplicate: true, id: null };
    throw error;
  }
  return { duplicate: false, id: data.id };
}

async function markEvent(id: string | null, fields: { processed: boolean; error?: string | null; order_id?: string | null }) {
  if (!id) return;
  await createAdminClient().from("payment_events").update({ ...fields, processed_at: new Date().toISOString() }).eq("id", id);
}

export type FinalizeOutcome = { status: "paid" | "already_paid" | "failed" | "pending" | "rejected" | "needs_review"; orderNumber: string | null; reason?: string };

/**
 * Applies a provider-VERIFIED payment result. Matches amount, currency and our
 * payment reference against the database before calling the transactional
 * mark_order_paid() function. Safe to call multiple times for the same payment.
 */
export async function finalizePayment(provider: string, verified: VerifiedPayment, eventId: string): Promise<FinalizeOutcome> {
  const db = createAdminClient();
  const event = await recordPaymentEvent(provider, eventId, `verify:${verified.status}`, verified.raw, verified.paymentRef);

  if (!verified.paymentRef) {
    await markEvent(event.id, { processed: true, error: "missing reference" });
    return { status: "rejected", orderNumber: null, reason: "missing_reference" };
  }
  const { data: payment } = await db.from("payments").select("*, orders(*)").eq("id", verified.paymentRef).eq("provider", provider).maybeSingle();
  if (!payment || !payment.orders) {
    await markEvent(event.id, { processed: true, error: "unknown payment" });
    return { status: "rejected", orderNumber: null, reason: "unknown_payment" };
  }
  const order = payment.orders;
  // Same payment reported again (duplicate callback / webhook retry): nothing to do.
  // A DIFFERENT successful payment for an already paid order continues below, and
  // mark_order_paid() puts it in the review queue as duplicate_payment.
  if (order.status === "paid" && (payment.status === "succeeded" || verified.status !== "succeeded")) {
    await markEvent(event.id, { processed: true, order_id: order.id });
    return { status: "already_paid", orderNumber: order.order_number };
  }

  if (verified.status === "pending") {
    await db.from("payments").update({ raw_verify: verified.raw as Json, failure_reason: verified.note ?? null }).eq("id", payment.id);
    await markEvent(event.id, { processed: true, order_id: order.id, error: verified.note ?? null });
    return { status: "pending", orderNumber: order.order_number, reason: verified.note };
  }

  if (verified.status === "failed" || verified.status === "cancelled") {
    if (payment.status !== "succeeded") {
      await db.from("payments").update({ status: verified.status === "cancelled" ? "cancelled" : "failed", raw_verify: verified.raw as Json }).eq("id", payment.id);
      await db.from("orders").update({ status: "failed" }).eq("id", order.id).eq("status", "pending");
    }
    await markEvent(event.id, { processed: true, order_id: order.id });
    if (verified.status === "failed") {
      await safeSend(order.customer_email, { template: "payment_failed", data: { name: order.customer_name, orderNumber: order.order_number, url: `${appUrl()}/cart` } }, `payment_failed:${payment.id}`);
    }
    return { status: "failed", orderNumber: order.order_number };
  }

  const check = checkVerifiedPayment({ paymentId: payment.id, amount: Number(payment.amount), currency: payment.currency }, verified);
  if (!check.ok || Number(payment.amount) !== Number(order.total) || payment.currency !== order.currency) {
    const reason = check.ok ? "order_payment_mismatch" : check.reason;
    await db.from("payments").update({ failure_reason: `verification mismatch: ${reason}`, raw_verify: verified.raw as Json }).eq("id", payment.id);
    await markEvent(event.id, { processed: true, order_id: order.id, error: reason });
    await db.from("audit_logs").insert({ action: "payment.verification_mismatch", entity_type: "order", entity_id: order.id, metadata: { reason, provider } });
    // A provider confirmed money for this payment but it doesn't match: a human must look at it.
    if (verified.status === "succeeded" && reason !== "reference_mismatch") {
      await db.rpc("queue_payment_review", { p_order_id: order.id, p_payment_id: payment.id, p_provider: provider, p_reason: reason, p_amount: verified.amount, p_currency: verified.currency, p_txn_id: verified.txnId ?? "", p_raw: verified.raw as Json });
      await notifyPaymentReview(order.order_number, reason, provider);
    }
    return { status: "rejected", orderNumber: order.order_number, reason };
  }

  const { data: result, error } = await db.rpc("mark_order_paid", {
    p_order_id: order.id,
    p_payment_id: payment.id,
    p_txn_id: verified.txnId ?? "",
    p_amount: verified.amount,
    p_currency: verified.currency,
    p_raw: verified.raw as Json,
  });
  if (error) {
    await markEvent(event.id, { processed: false, order_id: order.id, error: error.message });
    throw new PaymentError(`mark_order_paid failed: ${error.message}`, provider);
  }
  await markEvent(event.id, { processed: true, order_id: order.id });

  const r = result as { status?: string; reason?: string } | null;
  if (r?.status === "needs_review") {
    // Late payment for a cancelled/refunded order, duplicate payment, mismatch: no access, admin decides.
    await notifyPaymentReview(order.order_number, r.reason ?? "unknown", provider);
    return { status: "needs_review", orderNumber: order.order_number, reason: r.reason };
  }
  const status = r?.status === "already_paid" ? "already_paid" : "paid";
  if (status === "paid") await notifyOrderPaid(order.id);
  return { status, orderNumber: order.order_number };
}

/** Tells the admin that a payment is waiting in Admin → Payments → Review queue. */
export async function notifyPaymentReview(orderNumber: string, reason: string, provider: string) {
  const to = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!to) return;
  await safeSend(to, {
    template: "admin_payment_review",
    data: { orderNumber, reason: reason.replace(/_/g, " "), provider, url: `${appUrl()}/admin/payments` },
  }, `admin_payment_review:${orderNumber}:${reason}`);
}

/** Sends customer + admin notifications for a freshly paid order. */
export async function notifyOrderPaid(orderId: string) {
  const db = createAdminClient();
  const { data: order } = await db.from("orders").select("*, order_items(title, product_id), membership_plans(name)").eq("id", orderId).single();
  if (!order) return;
  const total = formatMoney(Number(order.total), order.currency as Currency);
  const base = appUrl();
  await safeSend(order.customer_email, {
    template: "payment_confirmation",
    data: { name: order.customer_name, orderNumber: order.order_number, total, method: order.payment_method, url: `${base}/account/orders/${order.id}` },
  }, `payment_confirmation:${order.id}`);
  const products = order.order_items.filter((i) => i.product_id).map((i) => i.title);
  if (products.length) {
    await safeSend(order.customer_email, {
      template: "download_available",
      data: { name: order.customer_name, products, url: order.user_id ? `${base}/account/downloads` : `${base}/register?email=${encodeURIComponent(order.customer_email)}` },
    }, `download_available:${order.id}`);
  }
  if (order.kind === "membership" && order.user_id) {
    const { data: m } = await db.from("memberships").select("expires_at").eq("order_id", order.id).maybeSingle();
    await safeSend(order.customer_email, {
      template: "membership_activated",
      data: { name: order.customer_name, plan: order.membership_plans?.name ?? "Membership", expires: m?.expires_at ? formatDate(m.expires_at) : "Lifetime", url: `${base}/account/membership` },
    }, `membership_activated:${order.id}`);
  }
  const adminEmail = getServerEnv().ADMIN_NOTIFICATION_EMAIL;
  await safeSend(adminEmail, { template: "admin_order", data: { orderNumber: order.order_number, total, customer: order.customer_email, url: `${base}/admin/orders/${order.id}` } }, `admin_order:${order.id}`);
}
