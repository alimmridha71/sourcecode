import "server-only";
import { getServerEnv, integrationStatus } from "@/lib/env";
import { PaymentError, type InitiateInput, type PaymentProvider, type VerifiedPayment } from "@/lib/payments/types";

function base() {
  return getServerEnv().BKASH_SANDBOX === "false"
    ? "https://tokenized.pay.bka.sh/v1.2.0-beta/tokenized/checkout"
    : "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout";
}

let tokenCache: { token: string; expiresAt: number } | null = null;

async function grantToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  const env = getServerEnv();
  if (!integrationStatus().bkash) throw new PaymentError("bKash is not configured", "bkash");
  const res = await fetch(`${base()}/token/grant`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", username: env.BKASH_USERNAME!, password: env.BKASH_PASSWORD! },
    body: JSON.stringify({ app_key: env.BKASH_APP_KEY, app_secret: env.BKASH_APP_SECRET }),
  });
  const json = (await res.json().catch(() => null)) as { id_token?: string; expires_in?: number; statusMessage?: string } | null;
  if (!res.ok || !json?.id_token) throw new PaymentError(`bKash token grant failed: ${json?.statusMessage ?? res.status}`, "bkash");
  tokenCache = { token: json.id_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return json.id_token;
}

async function call<T>(path: string, body: unknown): Promise<T> {
  const token = await grantToken();
  const res = await fetch(`${base()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: token, "X-App-Key": getServerEnv().BKASH_APP_KEY! },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({}))) as T;
}

type BkashPayment = {
  paymentID?: string;
  bkashURL?: string;
  trxID?: string;
  transactionStatus?: string;
  amount?: string;
  currency?: string;
  merchantInvoiceNumber?: string;
  statusCode?: string;
  statusMessage?: string;
};

export const bkash: PaymentProvider = {
  id: "bkash",
  label: "bKash",
  description: "Pay with your bKash wallet",
  currencies: ["BDT"],
  isConfigured: () => integrationStatus().bkash,
  async initiate(input: InitiateInput) {
    if (input.currency !== "BDT") throw new PaymentError("bKash only supports BDT", "bkash");
    const json = await call<BkashPayment>("/create", {
      mode: "0011",
      payerReference: input.customer.phone || input.orderNumber,
      callbackURL: `${input.appUrl}/api/payments/bkash/callback`,
      amount: input.amount.toFixed(2),
      currency: "BDT",
      intent: "sale",
      merchantInvoiceNumber: input.paymentId,
    });
    if (json.statusCode !== "0000" || !json.bkashURL || !json.paymentID) {
      throw new PaymentError(`bKash create failed: ${json.statusMessage ?? "unknown"}`, "bkash", json);
    }
    return { redirectUrl: json.bkashURL, sessionId: json.paymentID, raw: { paymentID: json.paymentID } };
  },
  async refund({ txnId, sessionId, amount, reason }) {
    const json = await call<{ statusCode?: string; refundTrxID?: string; statusMessage?: string }>("/payment/refund", {
      paymentID: sessionId,
      trxID: txnId,
      amount: amount.toFixed(2),
      sku: "digital",
      reason: reason.slice(0, 100),
    });
    const ok = !!json.refundTrxID;
    return { ok, reference: json.refundTrxID, raw: json, error: ok ? undefined : json.statusMessage };
  },
};

function toVerified(json: BkashPayment): VerifiedPayment {
  return {
    status: json.transactionStatus === "Completed" ? "succeeded" : json.transactionStatus === "Initiated" ? "pending" : "failed",
    paymentRef: json.merchantInvoiceNumber ?? null,
    txnId: json.trxID ?? null,
    amount: Number(json.amount ?? 0),
    currency: (json.currency ?? "BDT").toUpperCase(),
    raw: json,
  };
}

/** Executes the payment after the customer approves it, falling back to a status query (idempotent). */
export async function executeAndVerifyBkash(paymentID: string): Promise<VerifiedPayment> {
  const exec = await call<BkashPayment>("/execute", { paymentID });
  if (exec.transactionStatus === "Completed") return toVerified(exec);
  const status = await call<BkashPayment>("/payment/status", { paymentID });
  return toVerified(status);
}

export async function queryBkash(paymentID: string): Promise<VerifiedPayment> {
  return toVerified(await call<BkashPayment>("/payment/status", { paymentID }));
}
