"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { DEFAULT_SETTINGS, PRIVATE_SETTINGS_KEYS, type SiteSettings } from "@/lib/data/settings";
import { retryFailedEmails } from "@/lib/email/send";
import { slugify } from "@/lib/utils";
import { adminAction, adminFormAction, dbError, str, uuid } from "@/actions/admin/helpers";
import type { Json } from "@/types/database";

export const saveSectionAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  let content: Json;
  try {
    content = JSON.parse(str(fd, "content") || "{}");
    if (typeof content !== "object" || content === null || Array.isArray(content)) throw new Error();
  } catch {
    return { error: "Content must be a valid JSON object." };
  }
  const { error } = await createAdminClient()
    .from("homepage_sections")
    .update({
      title: str(fd, "title") || null,
      subtitle: str(fd, "subtitle") || null,
      content,
      is_active: fd.get("is_active") === "on",
      sort_order: Math.trunc(Number(str(fd, "sort_order")) || 0),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, "content.section_update", "homepage_section", id);
  revalidatePath("/", "layout");
  return { ok: true, message: "Section saved." };
});

export const saveFaqAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const question = str(fd, "question");
  const answer = str(fd, "answer");
  if (question.length < 5 || answer.length < 5) return { error: "Question and answer are required." };
  const values = { question: question.slice(0, 300), answer: answer.slice(0, 5000), sort_order: Math.trunc(Number(str(fd, "sort_order")) || 0), is_active: fd.get("is_active") === "on" };
  const db = createAdminClient();
  const { error } = id ? await db.from("faqs").update(values).eq("id", id) : await db.from("faqs").insert(values);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, id ? "faq.update" : "faq.create", "faq", id);
  revalidatePath("/", "layout");
  return { ok: true, message: "FAQ saved." };
});

export const deleteFaqAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  await createAdminClient().from("faqs").delete().eq("id", id);
  await audit(admin.id, "faq.delete", "faq", id);
  revalidatePath("/", "layout");
});

export const savePageAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const title = str(fd, "title");
  const slug = slugify(str(fd, "slug") || title);
  if (title.length < 2 || !slug) return { error: "Title is required." };
  const values = { title, slug, content: str(fd, "content").slice(0, 100000), seo_description: str(fd, "seo_description") || null, is_published: fd.get("is_published") === "on", updated_by: admin.id };
  const db = createAdminClient();
  const { error } = id ? await db.from("pages").update(values).eq("id", id) : await db.from("pages").insert(values);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, id ? "page.update" : "page.create", "page", id ?? slug);
  revalidatePath(`/pages/${slug}`);
  return { ok: true, message: "Page saved." };
});

/** Generic settings editor: values are coerced to the type of the default for each field. */
export const saveSettingsAction = adminAction(async (admin, fd) => {
  const key = str(fd, "key") as keyof SiteSettings;
  if (!(key in DEFAULT_SETTINGS)) return { error: "Unknown settings group." };
  const defaults = DEFAULT_SETTINGS[key] as Record<string, unknown>;
  const db = createAdminClient();
  const { data: existing } = await db.from("site_settings").select("value").eq("key", key).maybeSingle();
  const current = { ...defaults, ...((existing?.value as Record<string, unknown>) ?? {}) };
  const next: Record<string, unknown> = {};
  for (const [field, def] of Object.entries(current)) {
    const raw = fd.get(`f_${field}`);
    const sample = defaults[field] ?? def;
    if (typeof sample === "boolean") next[field] = raw === "on";
    else if (typeof sample === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) return { error: `${field} must be a non-negative number.` };
      next[field] = n;
    } else {
      const s = typeof raw === "string" ? raw.trim().slice(0, 2000) : "";
      next[field] = s === "" && (sample === null || sample === undefined) ? null : s;
    }
  }
  if (key === "currency" && !(Number(next.usd_rate) > 0)) return { error: "USD rate must be greater than 0." };
  if (key === "tax" && Number(next.rate_percent) > 50) return { error: "Tax rate looks too high." };
  if (key === "creator" && Number(next.platform_fee_percent) > 90) return { error: "Platform fee cannot exceed 90%." };
  if (key === "tracking") {
    const px = String(next.facebook_pixel_id ?? "").trim();
    const gtm = String(next.gtm_id ?? "").trim().toUpperCase();
    const ga = String(next.ga_measurement_id ?? "").trim().toUpperCase();
    if (px && !/^\d{5,25}$/.test(px)) return { error: "Facebook Pixel ID must be digits only (e.g. 123456789012345)." };
    if (gtm && !/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) return { error: "GTM ID must look like GTM-XXXXXXX." };
    if (ga && !/^G-[A-Z0-9]{4,16}$/.test(ga)) return { error: "GA4 Measurement ID must look like G-XXXXXXXXXX." };
    next.facebook_pixel_id = px;
    next.gtm_id = gtm;
    next.ga_measurement_id = ga;
  }
  if (key === "security" && (Number(next.download_url_ttl_seconds) < 30 || Number(next.download_url_ttl_seconds) > 900)) return { error: "Download link lifetime must be 30–900 seconds." };
  if (key === "recovery") {
    const { isAllowedWebhookUrl } = await import("@/lib/commerce/leads");
    if (next.webhook_url && !isAllowedWebhookUrl(String(next.webhook_url))) return { error: "Webhook URL must be a public https:// address (e.g. your n8n webhook)." };
    if (Number(next.webhook_delay_minutes) < 5 || Number(next.webhook_delay_minutes) > 10080) return { error: "Webhook delay must be 5–10080 minutes." };
  }
  const { error } = await db.from("site_settings").upsert({ key, value: next as Json, is_public: !PRIVATE_SETTINGS_KEYS.includes(key), updated_by: admin.id, updated_at: new Date().toISOString() });
  if (error) return { error: dbError(error)! };
  await audit(admin.id, "settings.update", "site_settings", key, { fields: Object.keys(next) });
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved." };
});

export const retryEmailsAction = adminAction(async (admin) => {
  const sent = await retryFailedEmails();
  await audit(admin.id, "email.retry", "email_logs", null, { sent });
  revalidatePath("/admin/emails");
  return { ok: true, message: `${sent} email(s) re-sent.` };
});
