import type { VerifiedPayment } from "@/lib/payments/types";

export type ExpectedPayment = { paymentId: string; amount: number; currency: string };

export type VerificationCheck =
  | { ok: true }
  | { ok: false; reason: "not_successful" | "reference_mismatch" | "currency_mismatch" | "amount_mismatch" };

/**
 * Confirms a provider-verified payment matches what we expect for this order.
 * Never pass browser-supplied values here — only data fetched from the provider.
 */
export function checkVerifiedPayment(expected: ExpectedPayment, verified: VerifiedPayment): VerificationCheck {
  if (verified.status !== "succeeded") return { ok: false, reason: "not_successful" };
  if (!verified.paymentRef || verified.paymentRef !== expected.paymentId) return { ok: false, reason: "reference_mismatch" };
  if (verified.currency.toUpperCase() !== expected.currency.toUpperCase()) return { ok: false, reason: "currency_mismatch" };
  const paid = Math.round(Number(verified.amount) * 100);
  const due = Math.round(Number(expected.amount) * 100);
  if (!Number.isFinite(paid) || paid !== due) return { ok: false, reason: "amount_mismatch" };
  return { ok: true };
}
