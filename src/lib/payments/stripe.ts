import "server-only";
import Stripe from "stripe";
import { getServerEnv, integrationStatus } from "@/lib/env";
import { PaymentError, type InitiateInput, type PaymentProvider, type VerifiedPayment } from "@/lib/payments/types";

let client: Stripe | null = null;
function stripeClient() {
  const key = getServerEnv().STRIPE_SECRET_KEY;
  if (!key) throw new PaymentError("Stripe is not configured", "stripe");
  // Fetch-based HTTP client works on Cloudflare Workers.
  client ??= new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
  return client;
}

export const stripe: PaymentProvider = {
  id: "stripe",
  label: "Card (Stripe)",
  description: "International Visa, Mastercard and Amex — charged in USD",
  currencies: ["USD"],
  isConfigured: () => integrationStatus().stripe,
  async initiate(input: InitiateInput) {
    if (input.currency !== "USD") throw new PaymentError("Stripe checkout is configured for USD", "stripe");
    const session = await stripeClient().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: input.customer.email,
        client_reference_id: input.paymentId,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: Math.round(input.amount * 100),
              product_data: { name: input.description.slice(0, 250) },
            },
          },
        ],
        metadata: { payment_id: input.paymentId, order_id: input.orderId, order_number: input.orderNumber },
        payment_intent_data: { metadata: { payment_id: input.paymentId, order_id: input.orderId } },
        success_url: `${input.appUrl}/api/payments/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${input.appUrl}/checkout/result?status=cancelled&order=${encodeURIComponent(input.orderNumber)}`,
      },
      { idempotencyKey: `checkout-${input.paymentId}` },
    );
    if (!session.url) throw new PaymentError("Stripe did not return a checkout URL", "stripe");
    return { redirectUrl: session.url, sessionId: session.id, raw: { id: session.id } };
  },
  async refund({ txnId, amount }) {
    try {
      const r = await stripeClient().refunds.create({ payment_intent: txnId, amount: Math.round(amount * 100) });
      return { ok: r.status === "succeeded" || r.status === "pending", reference: r.id, raw: { id: r.id, status: r.status } };
    } catch (e) {
      return { ok: false, raw: null, error: e instanceof Error ? e.message : "Refund failed" };
    }
  },
};

/** Retrieve the Checkout Session from Stripe and derive the verified state. */
export async function verifyStripeSession(sessionId: string): Promise<VerifiedPayment> {
  const s = await stripeClient().checkout.sessions.retrieve(sessionId);
  const status = s.payment_status === "paid" ? "succeeded" : s.status === "expired" ? "cancelled" : s.status === "complete" ? "pending" : "pending";
  return {
    status,
    paymentRef: s.metadata?.payment_id ?? s.client_reference_id ?? null,
    txnId: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null,
    amount: (s.amount_total ?? 0) / 100,
    currency: (s.currency ?? "").toUpperCase(),
    raw: { id: s.id, payment_status: s.payment_status, status: s.status, amount_total: s.amount_total, currency: s.currency },
  };
}

/** Verifies the Stripe-Signature header using Web Crypto (Workers compatible). */
export async function constructStripeEvent(rawBody: string, signature: string | null) {
  const secret = getServerEnv().STRIPE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new PaymentError("Missing Stripe webhook secret or signature", "stripe");
  return stripeClient().webhooks.constructEventAsync(rawBody, signature, secret, undefined, Stripe.createSubtleCryptoProvider());
}
