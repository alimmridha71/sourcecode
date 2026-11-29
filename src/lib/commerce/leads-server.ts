import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { appUrl } from "@/lib/env";
import { formatMoney } from "@/lib/utils";
import { fillTemplate, isAllowedWebhookUrl, productSummary, type LeadItem } from "@/lib/commerce/leads";

/** httpOnly cookie that ties a checkout visit to one lead row (the browser never sees or sends a lead id). */
export const LEAD_COOKIE = "sh_lead";
const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7 };

export async function leadSessionKey(create: boolean): Promise<string | null> {
  const jar = await cookies();
  const existing = jar.get(LEAD_COOKIE)?.value;
  if (existing && /^[0-9a-f-]{36}$/.test(existing)) return existing;
  if (!create) return null;
  const key = crypto.randomUUID();
  jar.set(LEAD_COOKIE, key, cookieOpts);
  return key;
}

export async function rotateLeadSession() {
  const key = crypto.randomUUID();
  (await cookies()).set(LEAD_COOKIE, key, cookieOpts);
  return key;
}

/** Ties the checkout's lead to the order it created, so paying that order converts the lead. */
export async function linkLeadToOrder(orderId: string) {
  const key = await leadSessionKey(false);
  if (!key) return;
  await createAdminClient().from("checkout_leads").update({ order_id: orderId, last_activity_at: new Date().toISOString() }).eq("session_key", key).in("status", ["incomplete", "contacted"]);
}

export type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  items: unknown;
  total: number;
  currency: string;
  plan_slug: string | null;
  created_at: string;
  last_activity_at: string;
};

export function leadMessageData(row: LeadRow, siteName: string) {
  const items = (Array.isArray(row.items) ? row.items : []) as LeadItem[];
  const first = items[0];
  const link = row.plan_slug ? `${appUrl()}/checkout?plan=${row.plan_slug}` : first?.slug && items.length === 1 ? `${appUrl()}/products/${first.slug}` : `${appUrl()}/cart`;
  return {
    name: row.name || "Customer",
    product: productSummary(items) || "your order",
    total: formatMoney(Number(row.total), row.currency === "USD" ? "USD" : "BDT"),
    link,
    site: siteName,
  };
}

export async function postWebhook(url: string, payload: unknown): Promise<{ ok: boolean; status: number }> {
  if (!isAllowedWebhookUrl(url)) return { ok: false, status: 0 };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "SourceHub-Recovery/1.0" },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export function webhookPayload(row: LeadRow, settings: { brandName: string; template: string }) {
  const data = leadMessageData(row, settings.brandName);
  return {
    event: "checkout.incomplete",
    lead_id: row.id,
    customer_name: row.name ?? "",
    customer_email: row.email ?? "",
    customer_phone: row.phone ?? "",
    products: (Array.isArray(row.items) ? row.items : []) as LeadItem[],
    product_name: data.product,
    total: Number(row.total),
    currency: row.currency,
    recovery_link: data.link,
    whatsapp_message: fillTemplate(settings.template, data),
    site_name: settings.brandName,
    site_url: appUrl(),
    started_at: row.created_at,
    last_activity_at: row.last_activity_at,
  };
}

/**
 * Sends leads that have been quiet for `webhook_delay_minutes` to the configured
 * webhook, once each. Rows are claimed (webhook_sent_at set) before sending, so
 * two Workers never send the same lead twice. Runs after captures, on the admin
 * page and from the maintenance cron.
 */
export async function dispatchLeadWebhooks(limit = 20): Promise<number> {
  const settings = await getSettings();
  const r = settings.recovery;
  if (!r?.enabled || !r.webhook_url || !isAllowedWebhookUrl(r.webhook_url)) return 0;
  const db = createAdminClient();
  const threshold = new Date(Date.now() - Math.max(5, Number(r.webhook_delay_minutes) || 30) * 60000).toISOString();
  const { data: due } = await db
    .from("checkout_leads")
    .select("id")
    .eq("status", "incomplete")
    .is("webhook_sent_at", null)
    .lte("last_activity_at", threshold)
    .order("last_activity_at")
    .limit(limit);
  if (!due?.length) return 0;
  const { data: claimed } = await db
    .from("checkout_leads")
    .update({ webhook_sent_at: new Date().toISOString() })
    .in("id", due.map((d) => d.id))
    .is("webhook_sent_at", null)
    .select("id, name, email, phone, items, total, currency, plan_slug, created_at, last_activity_at");
  let sent = 0;
  for (const row of claimed ?? []) {
    const res = await postWebhook(r.webhook_url, webhookPayload(row, { brandName: settings.brand.name, template: r.whatsapp_template }));
    if (res.ok) sent++;
    else console.warn(`recovery webhook failed for lead ${row.id}: HTTP ${res.status}`);
  }
  return sent;
}

