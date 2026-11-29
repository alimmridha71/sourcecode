import type { Currency } from "@/lib/utils";

export type PaymentProviderId = "sslcommerz" | "bkash" | "stripe" | "nagad";

export type InitiateInput = {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: Currency;
  customer: { name: string; email: string; phone?: string | null };
  description: string;
  appUrl: string;
};

export type InitiateResult = { redirectUrl: string; sessionId: string; raw: unknown };

/** Result of asking the PROVIDER (server-to-server) what happened to a payment. */
export type VerifiedPayment = {
  status: "succeeded" | "failed" | "cancelled" | "pending";
  /** Our payment id as echoed back by the provider (tran_id / merchantInvoiceNumber / metadata). */
  paymentRef: string | null;
  txnId: string | null;
  amount: number;
  currency: string;
  raw: unknown;
  note?: string;
};

export type RefundResult = { ok: boolean; reference?: string; raw: unknown; error?: string };

export interface PaymentProvider {
  id: PaymentProviderId;
  label: string;
  description: string;
  currencies: Currency[];
  isConfigured(): boolean;
  /** Reason the provider can't be used, shown to admins. */
  unavailableReason?: string;
  initiate(input: InitiateInput): Promise<InitiateResult>;
  refund?(args: { txnId: string; sessionId: string | null; amount: number; currency: string; reason: string }): Promise<RefundResult>;
}

export class PaymentError extends Error {
  constructor(message: string, public provider?: string, public details?: unknown) {
    super(message);
  }
}
