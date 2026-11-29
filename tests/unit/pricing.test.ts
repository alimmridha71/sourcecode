import { describe, expect, it } from "vitest";
import { calculateTotals, type PricingInput } from "@/lib/pricing";
import type { CouponRule } from "@/lib/coupons";

const noTax = { enabled: false, ratePercent: 0, inclusive: false };
const ctx = { now: new Date("2026-11-29T00:00:00Z"), userRedemptions: 0, userPaidOrders: 0, isAuthenticated: true };
const coupon = (over: Partial<CouponRule> = {}): CouponRule => ({
  id: "c1",
  code: "SAVE10",
  type: "percentage",
  value: 10,
  scope: "all",
  product_ids: [],
  category_ids: [],
  min_purchase: 0,
  max_discount: null,
  usage_limit: null,
  usage_limit_per_user: null,
  used_count: 0,
  first_order_only: false,
  starts_at: null,
  expires_at: null,
  is_active: true,
  ...over,
});
const base = (over: Partial<PricingInput> = {}): PricingInput => ({
  lines: [
    { kind: "product", productId: "p1", categoryId: "cat1", title: "A", unitPrice: 1000, quantity: 1 },
    { kind: "product", productId: "p2", categoryId: "cat2", title: "B", unitPrice: 500, quantity: 2 },
  ],
  currency: "BDT",
  usdRate: 120,
  membershipDiscountPercent: 0,
  tax: noTax,
  ...over,
});

describe("calculateTotals", () => {
  it("sums line subtotals", () => {
    const r = calculateTotals(base());
    expect(r.subtotal).toBe(2000);
    expect(r.total).toBe(2000);
  });

  it("applies membership discount before coupon", () => {
    const r = calculateTotals(base({ membershipDiscountPercent: 10, coupon: { rule: coupon(), ctx } }));
    expect(r.membershipDiscount).toBe(200);
    expect(r.couponDiscount).toBe(180); // 10% of 1800
    expect(r.total).toBe(1620);
  });

  it("caps percentage discount at max_discount", () => {
    const r = calculateTotals(base({ coupon: { rule: coupon({ value: 50, max_discount: 300 }), ctx } }));
    expect(r.couponDiscount).toBe(300);
    expect(r.total).toBe(1700);
  });

  it("fixed discount never exceeds eligible amount", () => {
    const r = calculateTotals(base({ coupon: { rule: coupon({ type: "fixed", value: 99999 }), ctx } }));
    expect(r.couponDiscount).toBe(2000);
    expect(r.total).toBe(0);
  });

  it("product-scoped coupon only discounts matching lines", () => {
    const r = calculateTotals(base({ coupon: { rule: coupon({ scope: "product", product_ids: ["p2"], value: 20 }), ctx } }));
    expect(r.couponDiscount).toBe(200);
    expect(r.lines.find((l) => l.productId === "p1")!.couponDiscount).toBe(0);
  });

  it("reports coupon errors instead of discounting", () => {
    const r = calculateTotals(base({ coupon: { rule: coupon({ expires_at: "2020-01-01T00:00:00Z" }), ctx } }));
    expect(r.couponApplied).toBe(false);
    expect(r.couponError).toBe("expired");
    expect(r.total).toBe(2000);
  });

  it("adds exclusive tax on the discounted amount", () => {
    const r = calculateTotals(base({ tax: { enabled: true, ratePercent: 5, inclusive: false }, coupon: { rule: coupon(), ctx } }));
    expect(r.tax).toBe(90);
    expect(r.total).toBe(1890);
  });

  it("converts to USD with components that add up exactly", () => {
    const r = calculateTotals(base({ currency: "USD", usdRate: 122, membershipDiscountPercent: 7, coupon: { rule: coupon({ value: 13 }), ctx } }));
    expect(r.currency).toBe("USD");
    expect(Math.round((r.subtotal - r.membershipDiscount - r.couponDiscount + r.tax) * 100) / 100).toBe(r.total);
  });

  it("clamps quantities to 1..20", () => {
    const r = calculateTotals(base({ lines: [{ kind: "product", productId: "p1", title: "A", unitPrice: 10, quantity: 999 }] }));
    expect(r.lines[0].quantity).toBe(20);
    const r2 = calculateTotals(base({ lines: [{ kind: "product", productId: "p1", title: "A", unitPrice: 10, quantity: -5 }] }));
    expect(r2.lines[0].quantity).toBe(1);
  });

  it("rejects invalid prices", () => {
    expect(() => calculateTotals(base({ lines: [{ kind: "product", title: "X", unitPrice: -1, quantity: 1 }] }))).toThrow();
    expect(() => calculateTotals(base({ lines: [{ kind: "product", title: "X", unitPrice: Number.NaN, quantity: 1 }] }))).toThrow();
  });

  it("does not apply membership discount to membership purchases", () => {
    const r = calculateTotals(base({ lines: [{ kind: "membership", membershipPlanId: "m", title: "Yearly", unitPrice: 5999, quantity: 1 }], membershipDiscountPercent: 30 }));
    expect(r.membershipDiscount).toBe(0);
    expect(r.total).toBe(5999);
  });
});
