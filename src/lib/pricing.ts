import { evaluateCoupon, type CouponContext, type CouponError, type CouponRule } from "@/lib/coupons";
import { convertFromBdt, round2, type Currency } from "@/lib/utils";

/** A cart/order line priced from DATABASE values (never from the browser). */
export type PricingLine = {
  kind: "product" | "membership";
  productId?: string | null;
  membershipPlanId?: string | null;
  categoryId?: string | null;
  title: string;
  /** Effective unit price in BDT (sale price if any). */
  unitPrice: number;
  quantity: number;
};

export type TaxConfig = { enabled: boolean; ratePercent: number; inclusive: boolean };

export type PricingInput = {
  lines: PricingLine[];
  currency: Currency;
  usdRate: number;
  /** Store-wide discount from the customer's active membership (0-90). Not applied to membership purchases. */
  membershipDiscountPercent: number;
  tax: TaxConfig;
  coupon?: { rule: CouponRule; ctx: CouponContext } | null;
};

export type PricedLine = PricingLine & { lineSubtotal: number; membershipDiscount: number; couponDiscount: number; lineTotal: number };

export type PricingResult = {
  currency: Currency;
  lines: PricedLine[];
  subtotal: number;
  membershipDiscount: number;
  couponDiscount: number;
  couponError: CouponError | null;
  couponApplied: boolean;
  tax: number;
  total: number;
};

const MAX_QTY = 20;

/**
 * Computes order totals. Calculation happens in BDT (catalogue currency); if the
 * order is in USD every component is converted and the total re-derived so the
 * parts always add up exactly.
 */
export function calculateTotals(input: PricingInput): PricingResult {
  const mPct = Math.min(Math.max(input.membershipDiscountPercent || 0, 0), 90);

  const base = input.lines.map((l) => {
    if (!Number.isFinite(l.unitPrice) || l.unitPrice < 0) throw new Error("Invalid unit price");
    const quantity = Math.min(Math.max(Math.trunc(l.quantity) || 1, 1), MAX_QTY);
    const lineSubtotal = round2(l.unitPrice * quantity);
    const membershipDiscount = l.kind === "product" ? round2((lineSubtotal * mPct) / 100) : 0;
    return { ...l, quantity, lineSubtotal, membershipDiscount, couponDiscount: 0, lineTotal: 0 };
  });

  const subtotal = round2(base.reduce((s, l) => s + l.lineSubtotal, 0));
  const membershipDiscount = round2(base.reduce((s, l) => s + l.membershipDiscount, 0));

  let couponDiscount = 0;
  let couponError: CouponError | null = null;
  let couponApplied = false;
  if (input.coupon) {
    const res = evaluateCoupon(
      input.coupon.rule,
      base.map((l) => ({ kind: l.kind, productId: l.productId, categoryId: l.categoryId, amount: l.lineSubtotal - l.membershipDiscount })),
      input.coupon.ctx,
    );
    if (res.ok) {
      couponApplied = true;
      couponDiscount = res.discount;
      // Allocate the coupon discount proportionally across eligible lines (for per-line records).
      let remaining = res.discount;
      const eligible = base.filter((l) => {
        const r = input.coupon!.rule;
        if (r.scope === "membership") return l.kind === "membership";
        if (l.kind !== "product") return false;
        if (r.scope === "product") return !!l.productId && r.product_ids.includes(l.productId);
        if (r.scope === "category") return !!l.categoryId && r.category_ids.includes(l.categoryId);
        return true;
      });
      eligible.forEach((l, i) => {
        const share = i === eligible.length - 1 ? remaining : round2((res.discount * (l.lineSubtotal - l.membershipDiscount)) / res.eligibleAmount);
        l.couponDiscount = Math.min(share, l.lineSubtotal - l.membershipDiscount);
        remaining = round2(remaining - l.couponDiscount);
      });
    } else {
      couponError = res.reason;
    }
  }

  const taxable = Math.max(subtotal - membershipDiscount - couponDiscount, 0);
  const tax = input.tax.enabled && !input.tax.inclusive ? round2((taxable * input.tax.ratePercent) / 100) : 0;

  for (const l of base) l.lineTotal = round2(l.lineSubtotal - l.membershipDiscount - l.couponDiscount);

  if (input.currency === "BDT") {
    return {
      currency: "BDT",
      lines: base,
      subtotal,
      membershipDiscount,
      couponDiscount,
      couponError,
      couponApplied,
      tax,
      total: round2(taxable + tax),
    };
  }

  const c = (n: number) => convertFromBdt(n, input.currency, input.usdRate);
  const lines = base.map((l) => ({
    ...l,
    unitPrice: c(l.unitPrice),
    lineSubtotal: c(l.lineSubtotal),
    membershipDiscount: c(l.membershipDiscount),
    couponDiscount: c(l.couponDiscount),
    lineTotal: c(l.lineTotal),
  }));
  const s = c(subtotal);
  const md = c(membershipDiscount);
  const cd = c(couponDiscount);
  const t = c(tax);
  return {
    currency: input.currency,
    lines,
    subtotal: s,
    membershipDiscount: md,
    couponDiscount: cd,
    couponError,
    couponApplied,
    tax: t,
    total: round2(Math.max(s - md - cd, 0) + t),
  };
}
