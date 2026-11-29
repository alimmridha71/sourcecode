import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { getSessionUser } from "@/lib/auth/session";
import { getCartEntries, getCouponCode } from "@/lib/commerce/cart";
import { priceCart } from "@/lib/commerce/pricing-context";
import { phoneKey, type LeadItem } from "@/lib/commerce/leads";
import { dispatchLeadWebhooks, leadSessionKey, rotateLeadSession } from "@/lib/commerce/leads-server";
import { rateLimit } from "@/lib/security/rate-limit";
import { isSameOrigin, noStoreHeaders } from "@/lib/security/request";
import { isSupabaseConfigured } from "@/lib/env";

const bodySchema = z.object({
  name: z.string().trim().max(200).optional().default(""),
  email: z.string().trim().max(254).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  plan: z.string().trim().max(80).regex(/^[a-z0-9-]*$/).optional().default(""),
});

const ok = (body: Record<string, unknown> = { ok: true }, status = 200) => NextResponse.json(body, { status, headers: noStoreHeaders });

/**
 * Saves what a buyer has typed at checkout (debounced from the form) so an admin can
 * follow up if they never pay. Products and prices come from the server-side cart —
 * nothing about the order is taken from the browser except contact details.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return ok({ error: "forbidden" }, 403);
  if (!isSupabaseConfigured()) return ok({ ok: false });
  const settings = await getSettings();
  if (!settings.recovery?.enabled) return ok({ ok: false, disabled: true });

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  if (!(await rateLimit("checkout", `lead:${ip}`, { limit: 40, windowSeconds: 600 }))) return ok({ ok: false }, 429);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return ok({ error: "invalid" }, 400);
  const { name, plan } = parsed.data;
  const email = z.email().safeParse(parsed.data.email.toLowerCase()).success ? parsed.data.email.toLowerCase() : "";
  const phone = parsed.data.phone.replace(/[^\d+\-\s()]/g, "");
  const pkey = phoneKey(phone);
  if (!pkey && !email) return ok({ ok: false, reason: "need phone or email" });

  const user = await getSessionUser();
  const db = createAdminClient();

  // Price what they're buying on the server.
  let items: LeadItem[] = [];
  let total = 0;
  let planSlug: string | null = null;
  if (plan) {
    const { data: p } = await db.from("membership_plans").select("name, slug, price, sale_price").eq("slug", plan).eq("is_active", true).maybeSingle();
    if (!p) return ok({ ok: false });
    total = Number(p.sale_price ?? p.price);
    items = [{ title: p.name, slug: null, price: total, quantity: 1 }];
    planSlug = p.slug;
  } else {
    const entries = await getCartEntries();
    if (!entries.length) return ok({ ok: false, reason: "empty cart" });
    const priced = await priceCart(entries, { userId: user?.id ?? null, currency: "BDT", couponCode: await getCouponCode() });
    const slugs = new Map(priced.products.map((p) => [p.id, p.slug]));
    items = priced.pricing.lines.map((l) => ({ title: l.title, slug: (l.productId && slugs.get(l.productId)) || null, price: l.unitPrice, quantity: l.quantity }));
    total = priced.pricing.total;
  }
  if (!items.length) return ok({ ok: false, reason: "empty cart" });

  const now = new Date().toISOString();
  const values = {
    user_id: user?.id ?? null,
    name: name || null,
    email: email || null,
    phone: phone || null,
    phone_key: pkey,
    items,
    total,
    currency: "BDT",
    plan_slug: planSlug,
    last_activity_at: now,
    ip,
    user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300),
  };

  let key = await leadSessionKey(true);
  const { data: existing } = await db.from("checkout_leads").select("id, status").eq("session_key", key!).maybeSingle();
  if (existing && (existing.status === "incomplete" || existing.status === "contacted")) {
    await db.from("checkout_leads").update(values).eq("id", existing.id);
  } else {
    if (existing) key = await rotateLeadSession(); // that visit already ended (paid or closed): start a fresh lead
    // Same phone came back within a day (other device / cleared cookies): keep one row per person.
    const since = new Date(Date.now() - 86400000).toISOString();
    const { data: samePerson } = pkey
      ? await db.from("checkout_leads").select("id").eq("phone_key", pkey).in("status", ["incomplete", "contacted"]).gte("last_activity_at", since).limit(1).maybeSingle()
      : { data: null };
    if (samePerson) await db.from("checkout_leads").update({ ...values, session_key: key! }).eq("id", samePerson.id);
    else await db.from("checkout_leads").insert({ ...values, session_key: key! });
  }

  after(() => dispatchLeadWebhooks().catch((e) => console.error("lead webhook dispatch failed", e)));
  return ok();
}
