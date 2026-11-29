import { describe, expect, it } from "vitest";
import { evaluateCoupon, normalizeCouponCode, type CouponRule } from "@/lib/coupons";

const now = new Date("2026-11-29T12:00:00Z");
const rule = (over: Partial<CouponRule> = {}): CouponRule => ({
  id: "c",
  code: "X",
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
const lines = [{ kind: "product" as const, productId: "p1", categoryId: "c1", amount: 1000 }];
const ctx = { now, userRedemptions: 0, userPaidOrders: 0, isAuthenticated: true };

describe("evaluateCoupon", () => {
  it("accepts a valid coupon", () => {
    expect(evaluateCoupon(rule(), lines, ctx)).toEqual({ ok: true, discount: 100, eligibleAmount: 1000 });
  });
  it.each([
    [{ is_active: false }, "inactive"],
    [{ starts_at: "2027-01-01T00:00:00Z" }, "not_started"],
    [{ expires_at: "2026-11-01T00:00:00Z" }, "expired"],
    [{ usage_limit: 5, used_count: 5 }, "usage_limit"],
    [{ min_purchase: 5000 }, "min_purchase"],
    [{ scope: "product" as const, product_ids: ["other"] }, "not_applicable"],
    [{ scope: "category" as const, category_ids: ["nope"] }, "not_applicable"],
    [{ scope: "membership" as const }, "not_applicable"],
  ])("rejects %o with %s", (over, reason) => {
    expect(evaluateCoupon(rule(over), lines, ctx)).toEqual({ ok: false, reason });
  });
  it("enforces per-user limits and requires login", () => {
    expect(evaluateCoupon(rule({ usage_limit_per_user: 1 }), lines, { ...ctx, userRedemptions: 1 })).toEqual({ ok: false, reason: "user_limit" });
    expect(evaluateCoupon(rule({ usage_limit_per_user: 1 }), lines, { ...ctx, isAuthenticated: false })).toEqual({ ok: false, reason: "login_required" });
  });
  it("enforces first-order-only", () => {
    expect(evaluateCoupon(rule({ first_order_only: true }), lines, { ...ctx, userPaidOrders: 2 })).toEqual({ ok: false, reason: "first_order_only" });
    expect(evaluateCoupon(rule({ first_order_only: true }), lines, ctx).ok).toBe(true);
  });
  it("category scope matches category lines", () => {
    expect(evaluateCoupon(rule({ scope: "category", category_ids: ["c1"] }), lines, ctx).ok).toBe(true);
  });
  it("normalises codes", () => {
    expect(normalizeCouponCode("  save 10 ")).toBe("SAVE10");
  });
});
