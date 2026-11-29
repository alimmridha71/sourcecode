"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { getSettings } from "@/lib/data/settings";
import { appUrl } from "@/lib/env";
import { isAllowedWebhookUrl, type LeadStatus } from "@/lib/commerce/leads";
import { postWebhook } from "@/lib/commerce/leads-server";
import { adminAction, adminFormAction, dbError, str, uuid } from "@/actions/admin/helpers";

const STATUSES: LeadStatus[] = ["incomplete", "contacted", "converted", "lost"];

function statusPatch(status: LeadStatus) {
  const now = new Date().toISOString();
  return {
    status,
    ...(status === "contacted" ? { contacted_at: now } : {}),
    ...(status === "converted" ? { converted_at: now } : {}),
  };
}

/** One-click status buttons (Contacted / Converted / Lost / Reopen). */
export const setLeadStatusAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") as LeadStatus;
  if (!STATUSES.includes(status)) throw new Error("Invalid status");
  await createAdminClient().from("checkout_leads").update(statusPatch(status)).eq("id", id);
  await audit(admin.id, "lead.status", "checkout_lead", id, { status });
  revalidatePath("/admin/incomplete-orders");
});

/** Edit form: status + private note. */
export const updateLeadAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") as LeadStatus;
  if (!STATUSES.includes(status)) return { error: "Pick a status." };
  const { error } = await createAdminClient()
    .from("checkout_leads")
    .update({ ...statusPatch(status), note: str(fd, "note").slice(0, 2000) || null })
    .eq("id", id);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, "lead.update", "checkout_lead", id, { status });
  revalidatePath("/admin/incomplete-orders");
  return { ok: true, message: "Saved." };
});

export const deleteLeadAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  await createAdminClient().from("checkout_leads").delete().eq("id", id);
  await audit(admin.id, "lead.delete", "checkout_lead", id);
  revalidatePath("/admin/incomplete-orders");
});

/** Housekeeping: removes converted / lost leads older than 90 days. */
export const purgeOldLeadsAction = adminFormAction(async (admin) => {
  const before = new Date(Date.now() - 90 * 86400000).toISOString();
  await createAdminClient().from("checkout_leads").delete().in("status", ["converted", "lost"]).lt("created_at", before);
  await audit(admin.id, "lead.purge", "checkout_lead", null, { before });
  revalidatePath("/admin/incomplete-orders");
});

/** Sends a sample lead to the configured webhook so the admin can build the n8n flow. */
export const testLeadWebhookAction = adminAction(async (admin) => {
  const settings = await getSettings();
  const url = settings.recovery?.webhook_url ?? "";
  if (!url) return { error: "Add a webhook_url first in Admin → Settings → Incomplete orders tracker." };
  if (!isAllowedWebhookUrl(url)) return { error: "Webhook URL must be a public https:// address." };
  const res = await postWebhook(url, {
    event: "checkout.incomplete",
    test: true,
    lead_id: "00000000-0000-0000-0000-000000000000",
    customer_name: "Test Customer",
    customer_email: "test@example.com",
    customer_phone: "+8801700000000",
    products: [{ title: "Sample Product", slug: "sample-product", price: 1800, quantity: 1 }],
    product_name: "Sample Product",
    total: 1800,
    currency: "BDT",
    recovery_link: `${appUrl()}/cart`,
    whatsapp_message: "Test message from SourceHub",
    site_name: settings.brand.name,
    site_url: appUrl(),
  });
  await audit(admin.id, "lead.webhook_test", "site_settings", "recovery", { status: res.status });
  return res.ok ? { ok: true, message: `Webhook works (HTTP ${res.status}).` } : { error: `Webhook did not accept the test (HTTP ${res.status || "no response"}).` };
});
