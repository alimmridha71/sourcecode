import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { calculateTotals, type PricingLine, type PricingResult } from "@/lib/pricing";
import { normalizeCouponCode, type CouponRule } from "@/lib/coupons";
import { effectivePrice, type Currency } from "@/lib/utils";
import type { CartEntry } from "@/lib/commerce/cart";

export type CartProduct = {
  id: string;
  slug: string;
  title: string;
  thumbnail_url: string | null;
  regular_price: number;
  sale_price: number | null;
  category_id: string | null;
  status: string;
};

export type PricedCart = {
  products: CartProduct[];
  pricing: PricingResult;
  coupon: CouponRule | null;
  couponCode: string | null;
  ownedProductIds: string[];
  membershipDiscountPercent: number;
};

/** Best store discount from the user's currently active memberships. */
export async function membershipDiscountFor(userId: string | null) {
  if (!userId) return 0;
  const { data } = await createAdminClient()
    .from("memberships")
    .select("expires_at, membership_plans(store_discount_percent)")
    .eq("user_id", userId)
    .eq("status", "active");
  const now = Date.now();
  return Math.max(
    0,
    ...(data ?? [])
      .filter((m) => m.expires_at === null || new Date(m.expires_at).getTime() > now)
      .map((m) => m.membership_plans?.store_discount_percent ?? 0),
  );
}

export async function loadCoupon(code: string | null, userId: string | null) {
  if (!code) return null;
  const db = createAdminClient();
  const { data: rule } = await db.from("coupons").select("*").eq("code", normalizeCouponCode(code)).maybeSingle();
  if (!rule) return null;
  let userRedemptions = 0;
  let userPaidOrders = 0;
  if (userId) {
    const [{ count: r }, { count: o }] = await Promise.all([
      db.from("coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", rule.id).eq("user_id", userId),
      db.from("orders").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "paid"),
    ]);
    userRedemptions = r ?? 0;
    userPaidOrders = o ?? 0;
  }
  const typed: CouponRule = {
    ...rule,
    value: Number(rule.value),
    min_purchase: Number(rule.min_purchase),
    max_discount: rule.max_discount === null ? null : Number(rule.max_discount),
  };
  return { rule: typed, ctx: { now: new Date(), userRedemptions, userPaidOrders, isAuthenticated: Boolean(userId) } };
}

/** Prices cart entries using database prices only. Unpublished products are dropped. */
export async function priceCart(entries: CartEntry[], opts: { userId: string | null; currency: Currency; couponCode: string | null }): Promise<PricedCart> {
  const settings = await getSettings();
  const ids = [...new Set(entries.map((e) => e.productId))];
  const db = ids.length ? createAdminClient() : null;
  const { data: rows } = db
    ? await db.from("products").select("id, slug, title, thumbnail_url, regular_price, sale_price, category_id, status").in("id", ids).eq("status", "published")
    : { data: [] as CartProduct[] };
  const products = (rows ?? []).map((r) => ({ ...r, regular_price: Number(r.regular_price), sale_price: r.sale_price === null ? null : Number(r.sale_price) }));

  let ownedProductIds: string[] = [];
  if (opts.userId && db) {
    const { data: owned } = await db.from("entitlements").select("product_id").eq("user_id", opts.userId).eq("status", "active").in("product_id", ids);
    ownedProductIds = (owned ?? []).map((o) => o.product_id);
  }

  const lines: PricingLine[] = entries
    .map((e) => {
      const p = products.find((x) => x.id === e.productId);
      if (!p) return null;
      return { kind: "product" as const, productId: p.id, categoryId: p.category_id, title: p.title, unitPrice: effectivePrice(p), quantity: e.quantity };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const membershipDiscountPercent = await membershipDiscountFor(opts.userId);
  const coupon = await loadCoupon(opts.couponCode, opts.userId);
  const pricing = calculateTotals({
    lines,
    currency: opts.currency,
    usdRate: settings.currency.usd_rate,
    membershipDiscountPercent,
    tax: { enabled: settings.tax.enabled, ratePercent: settings.tax.rate_percent, inclusive: settings.tax.inclusive },
    coupon,
  });
  if (opts.couponCode && !coupon) pricing.couponError = "not_applicable";
  return { products, pricing, coupon: coupon?.rule ?? null, couponCode: opts.couponCode, ownedProductIds, membershipDiscountPercent };
}
