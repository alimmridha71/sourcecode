import "server-only";
import { getServerEnv } from "@/lib/env";
import { queryBkash } from "@/lib/payments/bkash";
import { verifySslcommerz } from "@/lib/payments/sslcommerz";
import { verifyStripeSession } from "@/lib/payments/stripe";
import type { VerifiedPayment } from "@/lib/payments/types";

/** Asks the provider for the current state of a payment we initiated (admin "verify" button). */
export async function requeryPayment(payment: { id: string; provider: string; provider_session_id: string | null }): Promise<VerifiedPayment | null> {
  if (payment.provider === "stripe" && payment.provider_session_id) return verifyStripeSession(payment.provider_session_id);
  if (payment.provider === "bkash" && payment.provider_session_id) return queryBkash(payment.provider_session_id);
  if (payment.provider === "sslcommerz") {
    const env = getServerEnv();
    if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) return null;
    const base = env.SSLCOMMERZ_SANDBOX === "false" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
    const qs = new URLSearchParams({ tran_id: payment.id, store_id: env.SSLCOMMERZ_STORE_ID, store_passwd: env.SSLCOMMERZ_STORE_PASSWORD, format: "json" });
    const res = await fetch(`${base}/validator/api/merchantTransIDvalidationAPI.php?${qs}`, { cache: "no-store" });
    const json = (await res.json().catch(() => null)) as { element?: { val_id?: string; status?: string }[] } | null;
    const valid = json?.element?.find((e) => e.status === "VALID" || e.status === "VALIDATED");
    if (valid?.val_id) return verifySslcommerz(valid.val_id);
    return { status: "pending", paymentRef: payment.id, txnId: null, amount: 0, currency: "", raw: json ?? {}, note: "No validated transaction found yet" };
  }
  return null;
}
