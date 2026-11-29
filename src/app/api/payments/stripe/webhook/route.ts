import { NextResponse, type NextRequest } from "next/server";
import { constructStripeEvent, verifyStripeSession } from "@/lib/payments/stripe";
import { finalizePayment } from "@/lib/payments/service";

const HANDLED = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

/** Stripe webhook: signature verified with STRIPE_WEBHOOK_SECRET, then session re-fetched. */
export async function POST(req: NextRequest) {
  const body = await req.text();
  let event;
  try {
    event = await constructStripeEvent(body, req.headers.get("stripe-signature"));
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  if (!HANDLED.has(event.type)) return NextResponse.json({ received: true, ignored: event.type });

  const session = event.data.object as { id: string };
  try {
    const verified = await verifyStripeSession(session.id);
    if (event.type === "checkout.session.async_payment_failed") verified.status = "failed";
    const outcome = await finalizePayment("stripe", verified, event.id);
    return NextResponse.json({ received: true, status: outcome.status });
  } catch (err) {
    console.error("stripe webhook error", err);
    // 500 makes Stripe retry later; processing is idempotent.
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
