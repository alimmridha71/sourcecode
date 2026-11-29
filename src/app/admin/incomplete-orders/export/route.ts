import { NextResponse } from "next/server";
import { assertAdmin, AuthError } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { productSummary, toCsv, type LeadItem } from "@/lib/commerce/leads";
import { audit } from "@/lib/security/audit";

/** CSV of all leads (admins only). */
export async function GET() {
  let admin;
  try {
    admin = await assertAdmin();
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    throw e;
  }
  const { data } = await createAdminClient()
    .from("checkout_leads")
    .select("created_at, last_activity_at, name, phone, email, items, total, currency, status, note, contacted_at, converted_at, orders(order_number)")
    .order("created_at", { ascending: false })
    .limit(10000);
  const rows = (data ?? []).map((r) => [
    r.created_at,
    r.last_activity_at,
    r.name,
    r.phone,
    r.email,
    productSummary((Array.isArray(r.items) ? r.items : []) as LeadItem[]),
    r.total,
    r.currency,
    r.status,
    r.orders?.order_number ?? "",
    r.contacted_at,
    r.converted_at,
    r.note,
  ]);
  await audit(admin.id, "lead.export", "checkout_lead", null, { rows: rows.length });
  const csv = toCsv(["Started", "Last activity", "Name", "Phone", "Email", "Products", "Total", "Currency", "Status", "Order", "Contacted at", "Converted at", "Note"], rows);
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="incomplete-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
