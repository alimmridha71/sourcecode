import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";

/**
 * Cart storage: signed-in users keep their cart in Postgres (carts/cart_items, RLS
 * protected). Guests keep a small cookie of product ids + quantities that is
 * merged into the database cart on login. Prices are NEVER stored client-side.
 */

export const GUEST_CART_COOKIE = "sh_cart";
export const COUPON_COOKIE = "sh_coupon";
const MAX_ITEMS = 50;

const guestSchema = z.array(z.object({ p: z.uuid(), q: z.number().int().min(1).max(20) })).max(MAX_ITEMS);
export type CartEntry = { productId: string; quantity: number };

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 };

async function readGuestCart(): Promise<CartEntry[]> {
  const raw = (await cookies()).get(GUEST_CART_COOKIE)?.value;
  if (!raw) return [];
  try {
    const parsed = guestSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.map((e) => ({ productId: e.p, quantity: e.q })) : [];
  } catch {
    return [];
  }
}

async function writeGuestCart(entries: CartEntry[]) {
  const jar = await cookies();
  if (!entries.length) jar.delete(GUEST_CART_COOKIE);
  else jar.set(GUEST_CART_COOKIE, JSON.stringify(entries.slice(0, MAX_ITEMS).map((e) => ({ p: e.productId, q: e.quantity }))), cookieOpts);
}

async function ensureDbCart(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("carts").select("id").eq("user_id", userId).maybeSingle();
  if (data) return { supabase, cartId: data.id };
  const { data: created, error } = await supabase.from("carts").insert({ user_id: userId }).select("id").single();
  if (error || !created) throw new Error("Could not create cart");
  return { supabase, cartId: created.id };
}

export async function getCartEntries(): Promise<CartEntry[]> {
  const user = await getSessionUser();
  if (!user) return readGuestCart();
  const supabase = await createClient();
  const { data } = await supabase.from("carts").select("cart_items(product_id, quantity)").eq("user_id", user.id).maybeSingle();
  return (data?.cart_items ?? []).map((i) => ({ productId: i.product_id, quantity: i.quantity }));
}

export async function cartCount() {
  const entries = await getCartEntries();
  return entries.reduce((s, e) => s + e.quantity, 0);
}

export async function setCartItem(productId: string, quantity: number) {
  const q = Math.min(Math.max(Math.trunc(quantity), 0), 20);
  const user = await getSessionUser();
  if (!user) {
    const entries = (await readGuestCart()).filter((e) => e.productId !== productId);
    if (q > 0) entries.push({ productId, quantity: q });
    await writeGuestCart(entries);
    return;
  }
  const { supabase, cartId } = await ensureDbCart(user.id);
  if (q === 0) {
    await supabase.from("cart_items").delete().eq("cart_id", cartId).eq("product_id", productId);
  } else {
    await supabase.from("cart_items").upsert({ cart_id: cartId, product_id: productId, quantity: q }, { onConflict: "cart_id,product_id" });
  }
}

export async function clearCart() {
  const user = await getSessionUser();
  (await cookies()).delete(COUPON_COOKIE);
  if (!user) return writeGuestCart([]);
  const supabase = await createClient();
  const { data } = await supabase.from("carts").select("id").eq("user_id", user.id).maybeSingle();
  if (data) await supabase.from("cart_items").delete().eq("cart_id", data.id);
}

/** Called right after login: moves guest cookie items into the user's DB cart. */
export async function mergeGuestCart(userId: string) {
  const guest = await readGuestCart();
  if (!guest.length) return;
  const { supabase, cartId } = await ensureDbCart(userId);
  await supabase.from("cart_items").upsert(
    guest.map((g) => ({ cart_id: cartId, product_id: g.productId, quantity: g.quantity })),
    { onConflict: "cart_id,product_id", ignoreDuplicates: true },
  );
  await writeGuestCart([]);
}

export async function getCouponCode() {
  return (await cookies()).get(COUPON_COOKIE)?.value ?? null;
}

export async function setCouponCode(code: string | null) {
  const jar = await cookies();
  if (!code) jar.delete(COUPON_COOKIE);
  else jar.set(COUPON_COOKIE, code, { ...cookieOpts, maxAge: 60 * 60 * 24 });
}
