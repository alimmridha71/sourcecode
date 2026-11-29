import { NextResponse, type NextRequest } from "next/server";
import { verifyStripeSession } from "@/lib/payments/stripe";
import { finalizePayment } from "@/lib/payments/service";
import { appUrl } from "@/lib/env";

/** Customer returns from Stripe Checkout. We re-fetch the session from Stripe (server-side) before trusting it. */
export async function GET(req: NextRequest) {
  const sessionId = (req.nextUrl.searchParams.get("session_id") ?? "").slice(0, 200);
  const url = new URL("/checkout/result", appUrl());
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    url.searchParams.set("status", "error");
    return NextResponse.redirect(url, 303);
  }
  try {
    const verified = await verifyStripeSession(sessionId);
    const outcome = await finalizePayment("stripe", verified, `session:${sessionId}:${verified.status}`);
    if (outcome.orderNumber) url.searchParams.set("order", outcome.orderNumber);
    url.searchParams.set("status", outcome.status);
  } catch (err) {
    console.error("stripe return error", err);
    url.searchParams.set("status", "error");
  }
  return NextResponse.redirect(url, 303);
}
