import { NextResponse, type NextRequest } from "next/server";
import { verifySslcommerz } from "@/lib/payments/sslcommerz";
import { finalizePayment } from "@/lib/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/env";

/**
 * SSLCommerz posts to success / fail / cancel / ipn. Only the val_id is taken from
 * the request; the actual result is fetched from SSLCommerz's validation API.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!["success", "fail", "cancel", "ipn"].includes(action)) return NextResponse.json({ error: "not found" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const valId = String(form?.get("val_id") ?? "").slice(0, 100);
  const tranId = String(form?.get("tran_id") ?? "").slice(0, 100);

  let orderNumber: string | null = null;
  let status: string = action === "cancel" ? "cancelled" : action === "fail" ? "failed" : "processing";

  if ((action === "success" || action === "ipn") && valId) {
    try {
      const verified = await verifySslcommerz(valId);
      const outcome = await finalizePayment("sslcommerz", verified, `val:${valId}`);
      orderNumber = outcome.orderNumber;
      status = outcome.status;
    } catch (err) {
      console.error("sslcommerz finalize error", err);
      status = "error";
    }
  }

  if (action === "ipn") return NextResponse.json({ received: true, status });

  if (!orderNumber && /^[0-9a-f-]{36}$/i.test(tranId)) {
    const { data } = await createAdminClient().from("payments").select("orders(order_number)").eq("id", tranId).maybeSingle();
    orderNumber = data?.orders?.order_number ?? null;
  }
  const url = new URL("/checkout/result", appUrl());
  if (orderNumber) url.searchParams.set("order", orderNumber);
  url.searchParams.set("status", status);
  return NextResponse.redirect(url, 303);
}
