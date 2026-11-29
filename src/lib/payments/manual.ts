/**
 * Manual mobile-wallet payments ("Send Money + TrxID").
 * The customer pays to the store's personal/merchant number and submits the
 * Transaction ID. The order stays PENDING until an admin checks the wallet app
 * and confirms it — nothing is marked paid automatically.
 */
import type { SiteSettings } from "@/lib/data/settings";

export const MANUAL_METHOD_IDS = ["bkash_manual", "nagad_manual"] as const;
export type ManualMethodId = (typeof MANUAL_METHOD_IDS)[number];

export type ManualMethod = { id: ManualMethodId; wallet: "bKash" | "Nagad"; number: string; accountType: "personal" | "merchant"; label: string; description: string };

const BD_MOBILE = /^01[3-9]\d{8}$/;

export function normalizeBdMobile(input: string) {
  const digits = input.replace(/[^\d]/g, "");
  const local = digits.startsWith("880") ? digits.slice(2) : digits;
  return BD_MOBILE.test(local) ? local : null;
}

export function isManualMethod(id: string): id is ManualMethodId {
  return (MANUAL_METHOD_IDS as readonly string[]).includes(id);
}

export function manualMethods(s: SiteSettings["manual_payment"] | undefined): ManualMethod[] {
  if (!s?.enabled) return [];
  const accountType = s.account_type === "merchant" ? "merchant" : "personal";
  const how = accountType === "merchant" ? "Payment" : "Send Money";
  const out: ManualMethod[] = [];
  const b = normalizeBdMobile(s.bkash_number ?? "");
  const n = normalizeBdMobile(s.nagad_number ?? "");
  if (b) out.push({ id: "bkash_manual", wallet: "bKash", number: b, accountType, label: `bKash (${how})`, description: `${how} to ${b}, then enter your TrxID — confirmed after we verify` });
  if (n) out.push({ id: "nagad_manual", wallet: "Nagad", number: n, accountType, label: `Nagad (${how})`, description: `${how} to ${n}, then enter your TrxID — confirmed after we verify` });
  return out;
}

/** bKash/Nagad transaction IDs are short upper-case alphanumeric codes. */
export function normalizeTrxId(input: string) {
  const t = input.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9]{6,20}$/.test(t) ? t : null;
}
