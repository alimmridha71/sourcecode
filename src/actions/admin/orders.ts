"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { getProvider } from "@/lib/payments/registry";
import { finalizePayment, notifyOrderPaid } from "@/lib/payments/service";
import { requeryPayment } from "@/lib/payments/requery";
import { safeSend } from "@/lib/email/send";
import { appUrl } from "@/lib/env";
import { formatMoney, type Currency } from "@/lib/utils";
import { adminAction, adminFormAction, str, uuid } from "@/actions/admin/helpers";
import type { Json } from "@/types/database";

export const verifyPaymentAction = adminAction(async (admin, fd) => {
  const paymentId = uuid(fd, "payment_id");
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, provider, provider_session_id, order_id").eq("id", paymentId).single();
  if (!p) return { error: "Payment not found." };
  const verified = await requeryPayment(p);
  if (!verified) return { error: "This provider can't be re-queried (missing session id or credentials)." };
  const outcome = await finalizePayment(p.provider, verified, `admin-requery:${p.id}:${Date.now()}`);
  await audit(admin.id, "payment.requery", "payment", p.id, { outcome: outcome.status });
  revalidatePath(`/admin/orders/${p.order_id}`);
  return { ok: true, message: `Provider says: ${verified.status}. Result: ${outcome.status}${outcome.reason ? ` (${outcome.reason})` : ""}.` };
});

/** Manual confirmation (e.g. verified bank transfer). Requires a reason; fully audited. */
export const manualMarkPaidAction = adminAction(async (admin, fd) => {
  const orderId = uuid(fd, "order_id");
  const reason = str(fd, "reason");
  const reference = str(fd, "reference");
  if (reason.length < 10) return { error: "Explain how the payment was verified (at least 10 characters)." };
  if (fd.get("confirm") !== "on") return { error: "Tick the confirmation box." };
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, total, currency, status").eq("id", orderId).single();
  if (!o || !["pending", "failed"].includes(o.status)) return { error: "Only pending or failed orders can be confirmed." };
  const { data: pay, error } = await db
    .from("payments")
    .insert({ order_id: o.id, provider: "manual", amount: o.total, currency: o.currency, status: "pending", raw_init: { reason, reference, by: admin.id } as Json })
    .select("id")
    .single();
  if (error || !pay) return { error: "Could not record payment." };
  const { data: paidRes, error: rpcErr } = await db.rpc("mark_order_paid", {
    p_order_id: o.id,
    p_payment_id: pay.id,
    p_txn_id: reference || `manual-${pay.id.slice(0, 8)}`,
    p_amount: Number(o.total),
    p_currency: o.currency,
    p_raw: { manual: true, reason, reference, admin_id: admin.id } as Json,
    p_actor: admin.id,
  });
  if (rpcErr) return { error: rpcErr.message };
  if ((paidRes as { status?: string } | null)?.status === "needs_review") return { error: `Not granted — sent to the payment review queue (${(paidRes as { reason?: string }).reason}).` };
  await audit(admin.id, "order.manual_payment_confirmed", "order", o.id, { reason, reference });
  await notifyOrderPaid(o.id);
  revalidatePath(`/admin/orders/${o.id}`);
  return { ok: true, message: "Order marked as paid and access granted." };
});

export const refundOrderAction = adminAction(async (admin, fd) => {
  const orderId = uuid(fd, "order_id");
  const amount = Number(str(fd, "amount"));
  const reason = str(fd, "reason") || "Refund";
  const recordOnly = fd.get("record_only") === "on";
  if (!(amount > 0)) return { error: "Enter a refund amount." };
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, order_number, customer_name, customer_email, currency, total, payments(id, provider, provider_txn_id, provider_session_id, status, amount, refunded_amount)").eq("id", orderId).single();
  if (!o) return { error: "Order not found." };
  const pay = o.payments.find((p) => p.status === "succeeded" || p.status === "refunded");
  if (!pay) return { error: "No captured payment on this order." };
  if (amount > Number(pay.amount) - Number(pay.refunded_amount)) return { error: "Amount exceeds the refundable balance." };

  let providerRef: string | undefined;
  if (!recordOnly) {
    const provider = getProvider(pay.provider);
    if (!provider?.refund || !provider.isConfigured() || !pay.provider_txn_id) {
      return { error: `Automatic refunds aren't available for ${pay.provider}. Refund in the provider dashboard, then tick “record only”.` };
    }
    const r = await provider.refund({ txnId: pay.provider_txn_id, sessionId: pay.provider_session_id, amount, currency: o.currency, reason });
    if (!r.ok) return { error: `Provider refund failed: ${r.error ?? "unknown error"}` };
    providerRef = r.reference;
  }
  const { data: res, error } = await db.rpc("mark_order_refunded", { p_order_id: o.id, p_amount: amount, p_actor: admin.id, p_reason: reason });
  if (error) return { error: error.message };
  await db.from("payment_events").insert({ provider: pay.provider, event_id: `refund:${o.id}:${Date.now()}`, event_type: "refund", payment_id: pay.id, order_id: o.id, payload: { amount, reason, providerRef, recordOnly } as Json, processed: true, processed_at: new Date().toISOString() });
  await safeSend(o.customer_email, { template: "refund_confirmation", data: { name: o.customer_name, orderNumber: o.order_number, amount: formatMoney(amount, o.currency as Currency) } }, `refund_confirmation:${o.id}:${(res as { refunded_amount?: number } | null)?.refunded_amount ?? amount}`);
  revalidatePath(`/admin/orders/${o.id}`);
  return { ok: true, message: `Refund recorded (${(res as { status?: string })?.status}).` };
});

export const cancelOrderAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "order_id");
  const db = createAdminClient();
  await db.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", id).in("status", ["pending", "failed"]);
  await audit(admin.id, "order.cancel", "order", id);
  revalidatePath(`/admin/orders/${id}`);
});

export const resendInvoiceAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "order_id");
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, order_number, customer_name, customer_email, total, currency, payment_method, status, user_id").eq("id", id).single();
  if (!o || o.status !== "paid") return { error: "Only paid orders have invoices." };
  await safeSend(o.customer_email, {
    template: "payment_confirmation",
    data: { name: o.customer_name, orderNumber: o.order_number, total: formatMoney(Number(o.total), o.currency as Currency), method: o.payment_method, url: `${appUrl()}/account/orders/${o.id}` },
  });
  await audit(admin.id, "order.resend_invoice", "order", id);
  return { ok: true, message: "Invoice email sent (see Email logs for delivery status)." };
});

export const setOrderAccessAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "order_id");
  const revoke = fd.get("revoke") === "1";
  const db = createAdminClient();
  if (revoke) {
    await db.from("entitlements").update({ status: "revoked", revoked_at: new Date().toISOString(), revoke_reason: str(fd, "reason") || "admin" }).eq("order_id", id);
    const { data: ents } = await db.from("entitlements").select("id").eq("order_id", id);
    if (ents?.length) await db.from("licenses").update({ status: "revoked" }).in("entitlement_id", ents.map((e) => e.id));
  } else {
    await db.from("entitlements").update({ status: "active", revoked_at: null, revoke_reason: null }).eq("order_id", id);
    const { data: ents } = await db.from("entitlements").select("id").eq("order_id", id);
    if (ents?.length) await db.from("licenses").update({ status: "active" }).in("entitlement_id", ents.map((e) => e.id));
  }
  await audit(admin.id, revoke ? "order.revoke_access" : "order.restore_access", "order", id);
  revalidatePath(`/admin/orders/${id}`);
});

export const saveOrderNoteAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "order_id");
  await createAdminClient().from("orders").update({ admin_note: str(fd, "admin_note").slice(0, 2000) || null }).eq("id", id);
  await audit(admin.id, "order.note", "order", id);
  return { ok: true, message: "Note saved." };
});

// ---------------------------------------------------------------------------
// Manual wallet payments (Send Money + TrxID)
// ---------------------------------------------------------------------------

/** Admin checked their bKash/Nagad app and found the TrxID with the right amount. */
export const confirmManualPaymentAction = adminAction(async (admin, fd) => {
  const paymentId = uuid(fd, "payment_id");
  if (fd.get("confirm") !== "on") return { error: "Tick the box to confirm you found this payment in your wallet app." };
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, order_id, provider, provider_txn_id, amount, currency, status, raw_init, orders(status)").eq("id", paymentId).single();
  if (!p || !p.provider.endsWith("_manual")) return { error: "Not a manual payment." };
  if (p.status !== "pending") return { error: `This payment is already ${p.status}.` };
  if (!p.orders || !["pending", "failed"].includes(p.orders.status)) return { error: "This order can no longer be confirmed." };
  const { data: paidRes, error } = await db.rpc("mark_order_paid", {
    p_order_id: p.order_id,
    p_payment_id: p.id,
    p_txn_id: p.provider_txn_id ?? "",
    p_amount: Number(p.amount),
    p_currency: p.currency,
    p_raw: { verified_by: admin.id, verified_at: new Date().toISOString(), method: "manual_wallet_check", submitted: p.raw_init } as Json,
    p_actor: admin.id,
  });
  if (error) return { error: error.message };
  if ((paidRes as { status?: string } | null)?.status === "needs_review") return { error: `Not granted — sent to the payment review queue (${(paidRes as { reason?: string }).reason}).` };
  await audit(admin.id, "payment.manual_wallet_confirmed", "order", p.order_id, { provider: p.provider, trx: p.provider_txn_id, amount: p.amount });
  await notifyOrderPaid(p.order_id);
  revalidatePath(`/admin/orders/${p.order_id}`);
  revalidatePath("/admin/orders");
  return { ok: true, message: "Payment confirmed — the customer now has access and has been notified." };
});

/** TrxID not found / wrong amount: the order is marked failed and the customer told why. */
export const rejectManualPaymentAction = adminAction(async (admin, fd) => {
  const paymentId = uuid(fd, "payment_id");
  const reason = str(fd, "reason") || "We could not find this Transaction ID in our account.";
  const db = createAdminClient();
  const { data: p } = await db.from("payments").select("id, order_id, provider, provider_txn_id, status, orders(order_number, customer_name, customer_email, status)").eq("id", paymentId).single();
  if (!p || !p.provider.endsWith("_manual")) return { error: "Not a manual payment." };
  if (p.status !== "pending") return { error: `This payment is already ${p.status}.` };
  await db.from("payments").update({ status: "failed", failure_reason: `Rejected by admin: ${reason}`.slice(0, 500) }).eq("id", p.id);
  await db.from("orders").update({ status: "failed" }).eq("id", p.order_id).eq("status", "pending");
  await audit(admin.id, "payment.manual_wallet_rejected", "order", p.order_id, { provider: p.provider, trx: p.provider_txn_id, reason });
  if (p.orders) {
    await safeSend(p.orders.customer_email, { template: "payment_rejected", data: { name: p.orders.customer_name, orderNumber: p.orders.order_number, reason, url: `${appUrl()}/account/support/new` } }, `payment_rejected:${p.id}`);
  }
  revalidatePath(`/admin/orders/${p.order_id}`);
  return { ok: true, message: "Payment rejected and the customer was notified." };
});

/** Closes an item in the payment review queue (after refunding it or handling it in the provider dashboard). */
export const resolvePaymentReviewAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") === "dismissed" ? "dismissed" : "resolved";
  const note = str(fd, "note").slice(0, 2000);
  if (note.length < 5) return { error: "Write what you did (e.g. refunded in bKash, TrxID …)." };
  const db = createAdminClient();
  const { error } = await db.from("payment_reviews").update({ status, resolution_note: note, resolved_by: admin.id, resolved_at: new Date().toISOString() }).eq("id", id).eq("status", "open");
  if (error) return { error: error.message };
  await audit(admin.id, `payment_review.${status}`, "payment_review", id, { note });
  revalidatePath("/admin/payments");
  return { ok: true, message: "Closed." };
});
