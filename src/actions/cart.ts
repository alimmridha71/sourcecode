"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { setCartItem, getCartEntries, setCouponCode, clearCart } from "@/lib/commerce/cart";
import { loadCoupon } from "@/lib/commerce/pricing-context";
import { normalizeCouponCode } from "@/lib/coupons";
import { getSessionUser } from "@/lib/auth/session";
import { createPublicClient } from "@/lib/supabase/public";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { safeRedirectPath } from "@/lib/utils";
import type { ActionState } from "@/lib/validation/schemas";

const idSchema = z.uuid();

async function assertPurchasable(productId: string) {
  const { data } = await createPublicClient().from("products").select("id").eq("id", productId).eq("status", "published").maybeSingle();
  return Boolean(data);
}

export async function addToCartAction(fd: FormData) {
  const id = idSchema.safeParse(fd.get("productId"));
  if (!id.success || !(await assertPurchasable(id.data))) redirect("/products?error=unavailable");
  const existing = (await getCartEntries()).find((e) => e.productId === id.data);
  const qty = Math.min(Number(fd.get("quantity") ?? 1) || 1, 20);
  if (!existing) await setCartItem(id.data, qty);
  revalidatePath("/", "layout");
  if (fd.get("buyNow") === "1") redirect("/checkout");
  redirect(safeRedirectPath(String(fd.get("returnTo") ?? ""), "/cart"));
}

export async function updateCartItemAction(fd: FormData) {
  const id = idSchema.safeParse(fd.get("productId"));
  if (!id.success) return;
  const qty = Number(fd.get("quantity") ?? 1);
  await setCartItem(id.data, Number.isFinite(qty) ? qty : 1);
  revalidatePath("/", "layout");
}

export async function removeFromCartAction(fd: FormData) {
  const id = idSchema.safeParse(fd.get("productId"));
  if (!id.success) return;
  await setCartItem(id.data, 0);
  revalidatePath("/", "layout");
}

export async function applyCouponAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const code = normalizeCouponCode(String(fd.get("code") ?? ""));
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return { error: "Enter a valid coupon code." };
  if (!(await rateLimit("coupon", await clientIp()))) return { error: "Too many attempts. Try again later." };
  const user = await getSessionUser();
  const coupon = await loadCoupon(code, user?.id ?? null);
  if (!coupon) return { error: "Coupon not found." };
  await setCouponCode(code);
  revalidatePath("/cart");
  revalidatePath("/checkout");
  return { ok: true, message: `Coupon ${code} added. Eligibility is checked against your cart.` };
}

export async function removeCouponAction() {
  await setCouponCode(null);
  revalidatePath("/cart");
  revalidatePath("/checkout");
}

export async function setPreferenceAction(fd: FormData) {
  const jar = await cookies();
  const opts = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const };
  const lang = fd.get("lang");
  const currency = fd.get("currency");
  if (lang === "en" || lang === "bn") jar.set("lang", lang, opts);
  if (currency === "BDT" || currency === "USD") jar.set("currency", currency, opts);
  revalidatePath("/", "layout");
  let back = String(fd.get("returnTo") ?? "");
  if (!back) {
    try {
      const ref = new URL((await headers()).get("referer") ?? "/", "http://local");
      back = ref.pathname + ref.search;
    } catch {
      back = "/";
    }
  }
  redirect(safeRedirectPath(back, "/"));
}

export async function clearGuestCartAction() {
  const user = await getSessionUser();
  if (!user) await clearCart();
}
