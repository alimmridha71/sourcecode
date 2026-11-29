import "server-only";
import { getServerEnv, integrationStatus } from "@/lib/env";
import { PaymentError, type InitiateInput, type PaymentProvider, type VerifiedPayment } from "@/lib/payments/types";

function base() {
  return getServerEnv().SSLCOMMERZ_SANDBOX === "false" ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
}

function creds() {
  const env = getServerEnv();
  if (!env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) throw new PaymentError("SSLCommerz is not configured", "sslcommerz");
  return { store_id: env.SSLCOMMERZ_STORE_ID, store_passwd: env.SSLCOMMERZ_STORE_PASSWORD };
}

export const sslcommerz: PaymentProvider = {
  id: "sslcommerz",
  label: "SSLCommerz",
  description: "Cards, bKash, Nagad, Rocket and internet banking via SSLCommerz",
  currencies: ["BDT", "USD"],
  isConfigured: () => integrationStatus().sslcommerz,
  async initiate(input: InitiateInput) {
    const c = creds();
    const cb = `${input.appUrl}/api/payments/sslcommerz`;
    const body = new URLSearchParams({
      ...c,
      total_amount: input.amount.toFixed(2),
      currency: input.currency,
      tran_id: input.paymentId,
      success_url: `${cb}/success`,
      fail_url: `${cb}/fail`,
      cancel_url: `${cb}/cancel`,
      ipn_url: `${cb}/ipn`,
      cus_name: input.customer.name.slice(0, 50),
      cus_email: input.customer.email,
      cus_phone: input.customer.phone || "N/A",
      cus_add1: "N/A",
      cus_city: "Dhaka",
      cus_country: "Bangladesh",
      shipping_method: "NO",
      num_of_item: "1",
      product_name: input.description.slice(0, 250),
      product_category: "Digital",
      product_profile: "non-physical-goods",
      value_a: input.orderId,
    });
    const res = await fetch(`${base()}/gwprocess/v4/api.php`, { method: "POST", body });
    const json = (await res.json().catch(() => null)) as { status?: string; GatewayPageURL?: string; sessionkey?: string; failedreason?: string } | null;
    if (!res.ok || json?.status !== "SUCCESS" || !json.GatewayPageURL || !json.sessionkey) {
      throw new PaymentError(`SSLCommerz init failed: ${json?.failedreason ?? res.status}`, "sslcommerz", json);
    }
    return { redirectUrl: json.GatewayPageURL, sessionId: json.sessionkey, raw: { status: json.status, sessionkey: json.sessionkey } };
  },
  async refund({ txnId, amount, reason }) {
    const c = creds();
    const qs = new URLSearchParams({ ...c, bank_tran_id: txnId, refund_amount: amount.toFixed(2), refund_remarks: reason.slice(0, 200), v: "1", format: "json" });
    const res = await fetch(`${base()}/validator/api/merchantTransIDvalidationAPI.php?${qs}`);
    const json = (await res.json().catch(() => null)) as { APIConnect?: string; status?: string; refund_ref_id?: string; errorReason?: string } | null;
    const ok = json?.APIConnect === "DONE" && json?.status === "success";
    return { ok, reference: json?.refund_ref_id, raw: json, error: ok ? undefined : json?.errorReason ?? "Refund failed" };
  },
};

type SslValidation = {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  currency_type?: string;
  currency_amount?: string;
  bank_tran_id?: string;
  risk_level?: string;
  risk_title?: string;
};

/** Server-to-server validation of an SSLCommerz val_id (never trust the redirect alone). */
export async function verifySslcommerz(valId: string): Promise<VerifiedPayment> {
  const c = creds();
  const qs = new URLSearchParams({ val_id: valId, ...c, v: "1", format: "json" });
  const res = await fetch(`${base()}/validator/api/validationserverAPI.php?${qs}`, { cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as SslValidation;
  const valid = json.status === "VALID" || json.status === "VALIDATED";
  // risk_level 1 = flagged by SSLCommerz: hold for manual review instead of auto-fulfilling.
  const risky = json.risk_level === "1";
  return {
    status: valid ? (risky ? "pending" : "succeeded") : "failed",
    paymentRef: json.tran_id ?? null,
    txnId: json.bank_tran_id ?? json.val_id ?? null,
    amount: Number(json.currency_amount ?? json.amount ?? 0),
    currency: (json.currency_type ?? json.currency ?? "").toUpperCase(),
    raw: { ...json },
    note: risky ? `Held for review: ${json.risk_title ?? "risk flagged"}` : undefined,
  };
}
