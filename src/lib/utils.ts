import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type Currency = "BDT" | "USD";

export function formatMoney(amount: number, currency: Currency = "BDT") {
  if (currency === "USD") {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
  }
  return `৳${new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(amount)}`;
}

export function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function convertFromBdt(amountBdt: number, currency: Currency, usdRate: number) {
  if (currency === "BDT") return round2(amountBdt);
  if (!(usdRate > 0)) throw new Error("Invalid USD exchange rate");
  return round2(amountBdt / usdRate);
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function discountPercent(regular: number, sale: number | null | undefined) {
  if (sale == null || regular <= 0 || sale >= regular) return 0;
  return Math.round(((regular - sale) / regular) * 100);
}

export function effectivePrice(p: { regular_price: number; sale_price: number | null }) {
  return p.sale_price != null && p.sale_price < p.regular_price ? Number(p.sale_price) : Number(p.regular_price);
}

export function formatDate(value: string | Date | null | undefined, withTime = false) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

export function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

/** Only allow same-site relative redirects (prevents open redirects). */
export function safeRedirectPath(next: string | null | undefined, fallback = "/account") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

/** Converts ASCII digits to Bangla digits, e.g. 10 -> "১০". */
export function toBanglaDigits(value: number | string) {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** Discount label shown on cards and product pages, e.g. "১০% ছাড়". */
export function discountLabelBn(percent: number) {
  return `${toBanglaDigits(percent)}% ছাড়`;
}
