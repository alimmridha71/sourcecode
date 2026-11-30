import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/auth/session";
import { ClearGuestCart } from "@/components/cart/clear-guest-cart";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { isSupabaseConfigured } from "@/lib/env";
import { formatMoney, type Currency } from "@/lib/utils";

export const metadata: Metadata = { title: "Order status", robots: { index: false } };

/**
 * Shows the order status FROM THE DATABASE. The ?status query param only picks the
 * fallback copy; it never marks anything as paid.
 */
export default async function ResultPage({ searchParams }: { searchParams: Promise<{ order?: string; status?: string }> }) {
  const { order: orderNumber, status: hint } = await searchParams;
  const user = await getSessionUser();
  let order: { id: string; order_number: string; status: string; total: number; currency: string; user_id: string | null; kind: string; payment_method: string } | null = null;
  if (orderNumber && /^SH-\d{6}-\d{6}$/.test(orderNumber) && isSupabaseConfigured()) {
    const { data } = await createAdminClient().from("orders").select("id, order_number, status, total, currency, user_id, kind, payment_method").eq("order_number", orderNumber).maybeSingle();
    order = data;
  }
  const mine = order && user && order.user_id === user.id;
  const status = order?.status ?? (hint === "cancelled" ? "cancelled" : hint === "failed" ? "failed" : "unknown");


  const view =
    status === "paid"
      ? { Icon: CheckCircle2, tone: "text-success", title: "Payment verified — thank you!", text: "Your order is complete and your downloads are ready." }
      : hint === "needs_review" && order
        ? { Icon: Clock, tone: "text-warning", title: "Payment received — being reviewed", text: "Your payment arrived but could not be applied automatically (for example, the order had expired). Our team will check it and contact you — you'll either get your order or a full refund. You don't need to pay again." }
      : status === "pending" && order?.payment_method.endsWith("_manual")
        ? { Icon: Clock, tone: "text-warning", title: "Payment details received", text: "Thank you! We're checking your Transaction ID in our account. As soon as it's verified, your order is confirmed and the downloads appear in your account (you'll also get an email). This usually takes a few hours." }
        : status === "pending"
        ? { Icon: Clock, tone: "text-warning", title: "Waiting for payment confirmation", text: "We haven't received a verified confirmation from the payment provider yet. This page updates when it arrives — refresh in a minute. If you were charged, no action is needed." }
        : status === "cancelled"
          ? { Icon: XCircle, tone: "text-muted", title: "Payment cancelled", text: "You cancelled the payment. Your cart is still saved." }
          : { Icon: XCircle, tone: "text-danger", title: "Payment not completed", text: "The payment could not be verified. You have not been charged by us. Please try again or use another method." };

  return (
    <div className="container-page py-16">
      {status === "paid" && !user ? <ClearGuestCart /> : null}
      <Card className="mx-auto max-w-lg p-8 text-center">
        <view.Icon className={`mx-auto size-14 ${view.tone}`} aria-hidden />
        <h1 className="mt-4 text-2xl font-bold">{view.title}</h1>
        <p className="mt-2 text-muted">{view.text}</p>
        {order ? (
          <p className="mt-4 text-sm">
            Order <span className="font-mono font-semibold">{order.order_number}</span>
            {mine ? <> · {formatMoney(Number(order.total), order.currency as Currency)}</> : null}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {status === "paid" ? (
            user ? (
              <Link href={order?.kind === "membership" ? "/account/membership" : "/account/downloads"} className={buttonVariants()}>
                {order?.kind === "membership" ? "View membership" : "Go to My Downloads"}
              </Link>
            ) : (
              <Link href="/register" className={buttonVariants()}>
                Create an account with your order email to download
              </Link>
            )
          ) : status === "pending" || hint === "needs_review" ? (
            <Link href={`/checkout/result?order=${order?.order_number ?? ""}`} className={buttonVariants()}>
              Refresh status
            </Link>
          ) : (
            <Link href="/cart" className={buttonVariants()}>
              Back to cart
            </Link>
          )}
          {mine ? (
            <Link href={`/account/orders/${order!.id}`} className={buttonVariants({ variant: "outline" })}>
              View order
            </Link>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
