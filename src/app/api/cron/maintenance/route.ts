import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqualStr } from "@/lib/security/compare";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeSend } from "@/lib/email/send";
import { appUrl, isSupabaseConfigured } from "@/lib/env";
import { formatDate } from "@/lib/utils";
import { dispatchLeadWebhooks } from "@/lib/commerce/leads-server";

/**
 * Scheduled maintenance (call daily, e.g. Cloudflare Cron Trigger / external scheduler):
 * expires memberships & entitlements and emails "membership expiring" reminders.
 * Protected by CRON_SECRET (Authorization: Bearer <secret>).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeEqualStr(auth, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "database not configured" }, { status: 503 });

  const db = createAdminClient();
  await db.rpc("expire_stale_access");

  const in3 = new Date(Date.now() + 3 * 86400000);
  const in4 = new Date(Date.now() + 4 * 86400000);
  const { data: expiring } = await db
    .from("memberships")
    .select("id, expires_at, cancelled_at, membership_plans(name, slug), profiles(email, full_name)")
    .eq("status", "active")
    .gte("expires_at", in3.toISOString())
    .lt("expires_at", in4.toISOString());
  let reminded = 0;
  for (const m of expiring ?? []) {
    if (m.cancelled_at) continue;
    await safeSend(m.profiles?.email, {
      template: "membership_expiring",
      data: { name: m.profiles?.full_name ?? "there", plan: m.membership_plans?.name ?? "Membership", expires: formatDate(m.expires_at), url: `${appUrl()}/checkout?plan=${m.membership_plans?.slug ?? ""}` },
    });
    reminded++;
  }
  // Abandon stale pending orders after 48 h.
  await db.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString(), admin_note: "auto-cancelled: unpaid 48h" }).eq("status", "pending").lt("created_at", new Date(Date.now() - 48 * 3600000).toISOString());
  const leadsSent = await dispatchLeadWebhooks(100).catch(() => 0);
  return NextResponse.json({ ok: true, reminded, leadsSent });
}
