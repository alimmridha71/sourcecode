import { round2 } from "@/lib/utils";

export type CouponRule = {
  id: string;
  code: string;
  type: "percentage" | "fixed";
  value: number;
  scope: "all" | "product" | "category" | "membership";
  product_ids: string[];
  category_ids: string[];
  min_purchase: number;
  max_discount: number | null;
  usage_limit: number | null;
  usage_limit_per_user: number | null;
  used_count: number;
  first_order_only: boolean;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
};

export type CouponLine = {
  kind: "product" | "membership";
  productId?: string | null;
  categoryId?: string | null;
  /** Line amount after membership discount, in BDT. */
  amount: number;
};

export type CouponContext = {
  now: Date;
  /** Number of this customer's previous redemptions of this coupon. */
  userRedemptions: number;
  /** Number of this customer's previously paid orders. */
  userPaidOrders: number;
  isAuthenticated: boolean;
};

export type CouponResult =
  | { ok: true; discount: number; eligibleAmount: number }
  | { ok: false; reason: CouponError };

export type CouponError =
  | "inactive"
  | "not_started"
  | "expired"
  | "usage_limit"
  | "user_limit"
  | "first_order_only"
  | "login_required"
  | "min_purchase"
  | "not_applicable";

export const couponErrorMessages: Record<CouponError, string> = {
  inactive: "This coupon is not active.",
  not_started: "This coupon is not valid yet.",
  expired: "This coupon has expired.",
  usage_limit: "This coupon has reached its usage limit.",
  user_limit: "You have already used this coupon.",
  first_order_only: "This coupon is only valid on your first order.",
  login_required: "Please log in to use this coupon.",
  min_purchase: "Your order does not meet the minimum purchase for this coupon.",
  not_applicable: "This coupon does not apply to the items in your cart.",
};

function lineEligible(rule: CouponRule, line: CouponLine) {
  switch (rule.scope) {
    case "all":
      return line.kind === "product";
    case "product":
      return line.kind === "product" && !!line.productId && rule.product_ids.includes(line.productId);
    case "category":
      return line.kind === "product" && !!line.categoryId && rule.category_ids.includes(line.categoryId);
    case "membership":
      return line.kind === "membership";
  }
}

/** Pure coupon evaluation. All monetary values are BDT. */
export function evaluateCoupon(rule: CouponRule, lines: CouponLine[], ctx: CouponContext): CouponResult {
  if (!rule.is_active) return { ok: false, reason: "inactive" };
  if (rule.starts_at && new Date(rule.starts_at) > ctx.now) return { ok: false, reason: "not_started" };
  if (rule.expires_at && new Date(rule.expires_at) <= ctx.now) return { ok: false, reason: "expired" };
  if (rule.usage_limit != null && rule.used_count >= rule.usage_limit) return { ok: false, reason: "usage_limit" };
  if ((rule.usage_limit_per_user != null || rule.first_order_only) && !ctx.isAuthenticated) {
    return { ok: false, reason: "login_required" };
  }
  if (rule.usage_limit_per_user != null && ctx.userRedemptions >= rule.usage_limit_per_user) {
    return { ok: false, reason: "user_limit" };
  }
  if (rule.first_order_only && ctx.userPaidOrders > 0) return { ok: false, reason: "first_order_only" };

  const total = lines.reduce((s, l) => s + l.amount, 0);
  if (total < Number(rule.min_purchase || 0)) return { ok: false, reason: "min_purchase" };

  const eligibleAmount = round2(lines.filter((l) => lineEligible(rule, l)).reduce((s, l) => s + l.amount, 0));
  if (eligibleAmount <= 0) return { ok: false, reason: "not_applicable" };

  let discount = rule.type === "percentage" ? (eligibleAmount * Number(rule.value)) / 100 : Number(rule.value);
  if (rule.max_discount != null) discount = Math.min(discount, Number(rule.max_discount));
  discount = round2(Math.min(discount, eligibleAmount));
  return { ok: true, discount, eligibleAmount };
}

export function normalizeCouponCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}
