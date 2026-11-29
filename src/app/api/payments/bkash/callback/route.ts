import { NextResponse, type NextRequest } from "next/server";
import { executeAndVerifyBkash, queryBkash } from "@/lib/payments/bkash";
import { finalizePayment } from "@/lib/payments/service";
import { appUrl } from "@/lib/env";

/** bKash redirects the customer here. The result is confirmed via execute/status APIs. */
export async function GET(req: NextRequest) {
  const paymentID = (req.nextUrl.searchParams.get("paymentID") ?? "").slice(0, 100);
  const cbStatus = req.nextUrl.searchParams.get("status");
  const url = new URL("/checkout/result", appUrl());

  if (!paymentID) {
    url.searchParams.set("status", "error");
    return NextResponse.redirect(url, 303);
  }
  try {
    const verified = cbStatus === "success" ? await executeAndVerifyBkash(paymentID) : await queryBkash(paymentID);
    if (cbStatus === "cancel" && verified.status !== "succeeded") verified.status = "cancelled";
    const outcome = await finalizePayment("bkash", verified, `bkash:${paymentID}:${verified.status}`);
    if (outcome.orderNumber) url.searchParams.set("order", outcome.orderNumber);
    url.searchParams.set("status", outcome.status);
  } catch (err) {
    console.error("bkash callback error", err);
    url.searchParams.set("status", "error");
  }
  return NextResponse.redirect(url, 303);
}
