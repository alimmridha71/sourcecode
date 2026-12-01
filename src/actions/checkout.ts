"use server";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getCartEntries, getCouponCode } from "@/lib/commerce/cart";
import { priceCart, loadCoupon } from "@/lib/commerce/pricing-context";
import { calculateTotals } from "@/lib/pricing";
import { couponErrorMessages } from "@/lib/coupons";
import { getSettings } from "@/lib/data/settings";
import { availableProviders, getProvider } from "@/lib/payments/registry";
import { startPayment, notifyOrderPaid } from "@/lib/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { safeSend } from "@/lib/email/send";
import { appUrl } from "@/lib/env";
import { formatMoney, type Currency } from "@/lib/utils";
import { checkoutSchema, zodFieldErrors, type ActionState } from "@/lib/validation/schemas";
import { isManualMethod, manualMethods, normalizeBdMobile, normalizeTrxId } from "@/lib/payments/manual";
import { getServerEnv } from "@/lib/env";
import type { PricingResult } from "@/lib/pricing";
import { linkLeadToOrder } from "@/lib/commerce/leads-server";

/**
 * Creates a PENDING order from server-side prices and redirects to the payment
 * provider. Nothing submitted by the browser (prices, totals, status) is trusted.
 */
export async function placeOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = checkoutSchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: "Please check the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  const input = parsed.data;
  const ip = await clientIp();
  if (!(await rateLimit("checkout", ip))) return { error: "Too many checkout attempts. Please wait a few minutes." };

  const settings = await getSettings();
  const user = await getSessionUser();
  if (user?.profile.status === "suspended") return { error: "Your account is suspended." };
  if (!user && !settings.checkout.guest_checkout_enabled) return { error: "Please log in to check out." };
  if (user && user.email.toLowerCase() !== input.customer_email) {
    return { error: "Use your account email address for this order.", fieldErrors: { customer_email: ["Must match your account email"] } };
  }

  // Either an online gateway (redirect + provider verification) or a manual wallet
  // payment (Send Money + TrxID, confirmed later by an admin).
  const manual = isManualMethod(input.payment_method) ? manualMethods(settings.manual_payment).find((m) => m.id === input.payment_method) ?? null : null;
  const provider = manual ? null : getProvider(input.payment_method);
  const enabled = availableProviders(settings.payments).map((p) => p.id);
  if (!manual && (!provider || !enabled.includes(provider.id))) return { error: "That payment method is not available." };
  const methodId = manual ? manual.id : provider!.id;
  const currency: Currency = manual || provider!.currencies.includes("BDT") ? "BDT" : "USD";
  const senderNumber = manual ? normalizeBdMobile(input.sender_number ?? "") : null;
  const trxId = manual ? normalizeTrxId(input.trx_id ?? "") : null;
  if (manual && (!senderNumber || !trxId)) return { error: "Enter the number you paid from and the Transaction ID." };

  const db = createAdminClient();

  // Idempotency: a resubmitted form re-uses the same pending order instead of creating a duplicate.
  const { data: existing } = await db.from("orders").select("id, status, user_id, order_number").eq("idempotency_key", input.idempotency_key).maybeSingle();
  if (existing) {
    if (existing.user_id !== (user?.id ?? null)) return { error: "Invalid checkout session. Please reload the page." };
    if (existing.status === "paid" || manual) redirect(`/checkout/result?order=${encodeURIComponent(existing.order_number)}`);
    let url: string;
    try {
      url = await startPayment(existing.id);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Could not start payment." };
    }
    redirect(url);
  }

  const couponCode = await getCouponCode();
  let pricing: PricingResult;
  let kind: "products" | "membership" = "products";
  let planId: string | null = null;
  let productLines: { productId: string; title: string }[] = [];

  if (input.plan) {
    if (!user) return { error: "Please create an account or log in to buy a membership." };
    const { data: plan } = await db.from("membership_plans").select("*").eq("slug", input.plan).eq("is_active", true).maybeSingle();
    if (!plan) return { error: "That membership plan is not available." };
    kind = "membership";
    planId = plan.id;
    const coupon = await loadCoupon(couponCode, user.id);
    pricing = calculateTotals({
      lines: [{ kind: "membership", membershipPlanId: plan.id, title: plan.name, unitPrice: Number(plan.sale_price ?? plan.price), quantity: 1 }],
      currency,
      usdRate: settings.currency.usd_rate,
      membershipDiscountPercent: 0,
      tax: { enabled: settings.tax.enabled, ratePercent: settings.tax.rate_percent, inclusive: settings.tax.inclusive },
      coupon: coupon?.rule.scope === "membership" ? coupon : null,
    });
  } else {
    const entries = await getCartEntries();
    if (!entries.length) return { error: "Your cart is empty." };
    const priced = await priceCart(entries, { userId: user?.id ?? null, currency, couponCode });
    if (!priced.pricing.lines.length) return { error: "The products in your cart are no longer available." };
    if (priced.ownedProductIds.length) {
      const owned = priced.products.filter((p) => priced.ownedProductIds.includes(p.id)).map((p) => p.title);
      return { error: `You already own: ${owned.join(", ")}. Remove it from your cart — it's in My Downloads.` };
    }
    pricing = priced.pricing;
    productLines = pricing.lines.map((l) => ({ productId: l.productId!, title: l.title }));
  }

  if (couponCode && pricing.couponError) return { error: couponErrorMessages[pricing.couponError] };
  const couponRow = couponCode && pricing.couponApplied ? (await loadCoupon(couponCode, user?.id ?? null))?.rule ?? null : null;

  const { data: order, error } = await db
    .from("orders")
    .insert({
      user_id: user?.id ?? null,
      kind,
      membership_plan_id: planId,
      customer_name: input.customer_name,
      customer_email: input.customer_email,
      customer_phone: input.customer_phone,
      billing: { company: input.company, address: input.address, city: input.city, country: input.country },
      currency,
      subtotal: pricing.subtotal,
      discount_total: pricing.couponDiscount,
      membership_discount: pricing.membershipDiscount,
      tax_total: pricing.tax,
      total: pricing.total,
      coupon_id: couponRow?.id ?? null,
      coupon_code: couponRow?.code ?? null,
      status: "pending",
      payment_method: methodId,
      idempotency_key: input.idempotency_key,
      client_ip: ip,
    })
    .select("id, order_number")
    .single();
  if (error || !order) return { error: "Could not create your order. Please try again." };

  const items = pricing.lines.map((l) => ({
    order_id: order.id,
    product_id: l.kind === "product" ? l.productId ?? null : null,
    membership_plan_id: l.kind === "membership" ? l.membershipPlanId ?? null : null,
    title: l.title,
    unit_price: l.unitPrice,
    quantity: l.quantity,
    discount: Math.round((l.membershipDiscount + l.couponDiscount) * 100) / 100,
    line_total: l.lineTotal,
  }));
  const { error: itemsError } = await db.from("order_items").insert(items);
  if (itemsError) {
    await db.from("orders").update({ status: "cancelled", admin_note: "item insert failed" }).eq("id", order.id);
    return { error: "Could not create your order. Please try again." };
  }
  await linkLeadToOrder(order.id).catch(() => undefined);

  await safeSend(input.customer_email, {
    template: "order_confirmation",
    data: {
      name: input.customer_name,
      orderNumber: order.order_number,
      total: formatMoney(pricing.total, currency),
      items: kind === "membership" ? pricing.lines.map((l) => l.title) : productLines.map((p) => p.title),
      url: user ? `${appUrl()}/account/orders/${order.id}` : `${appUrl()}/checkout/result?order=${order.order_number}`,
    },
  }, `order_confirmation:${order.id}`);

  // A fully-discounted order has nothing to charge; it is fulfilled without a gateway.
  if (pricing.total === 0) {
    const { data: pay } = await db.from("payments").insert({ order_id: order.id, provider: "free", amount: 0, currency, status: "pending" }).select("id").single();
    if (pay) {
      const { error: paidErr } = await db.rpc("mark_order_paid", { p_order_id: order.id, p_payment_id: pay.id, p_txn_id: `free-${order.order_number}`, p_amount: 0, p_currency: currency, p_raw: { reason: "zero_total" } });
      if (!paidErr) await notifyOrderPaid(order.id);
    }
    redirect(`/checkout/result?order=${encodeURIComponent(order.order_number)}`);
  }

  if (manual) {
    // The TrxID is stored as the provider transaction id; a unique index stops the
    // same TrxID being reused for a second order.
    const { error: payErr } = await db.from("payments").insert({
      order_id: order.id,
      provider: manual.id,
      provider_txn_id: trxId,
      amount: pricing.total,
      currency,
      status: "pending",
      raw_init: { sender_number: senderNumber, paid_to: manual.number, wallet: manual.wallet, account_type: manual.accountType, submitted_at: new Date().toISOString() },
    });
    if (payErr) {
      await db.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString(), admin_note: "Duplicate or invalid TrxID at checkout" }).eq("id", order.id);
      return payErr.code === "23505"
        ? { error: "This Transaction ID has already been used for another order. Please check your SMS and enter the correct TrxID.", fieldErrors: { trx_id: ["Already used"] } }
        : { error: "Could not save your payment details. Please try again." };
    }
    await safeSend(getServerEnv().ADMIN_NOTIFICATION_EMAIL, {
      template: "admin_verify_payment",
      data: { orderNumber: order.order_number, total: formatMoney(pricing.total, currency), customer: input.customer_email, wallet: manual.wallet, trxId: trxId!, sender: senderNumber!, url: `${appUrl()}/admin/orders/${order.id}` },
    }, `admin_verify_payment:${order.id}`);
    redirect(`/checkout/result?order=${encodeURIComponent(order.order_number)}`);
  }

  let url: string;
  try {
    url = await startPayment(order.id);
  } catch (e) {
    return { error: `${e instanceof Error ? e.message : "Payment could not be started"}. Your order ${order.order_number} is saved — you can retry from your account.` };
  }
  redirect(url);
}

/** Retry payment for one of the user's own pending/failed orders. */
export async function retryPaymentAction(fd: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const orderId = String(fd.get("orderId") ?? "");
  const { data: order } = await createAdminClient().from("orders").select("id, user_id, status").eq("id", orderId).maybeSingle();
  if (!order || order.user_id !== user.id || !["pending", "failed"].includes(order.status)) redirect("/account/orders?error=not_payable");
  let url = "/account/orders?error=payment_unavailable";
  try {
    url = await startPayment(order.id);
  } catch {
    /* fall through to error url */
  }
  redirect(url);
}
