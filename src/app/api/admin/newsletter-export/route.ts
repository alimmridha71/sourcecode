import { NextResponse } from "next/server";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { noStoreHeaders } from "@/lib/security/request";

export async function GET() {
  const user = await getSessionUser();
  if (!user || !isAdminRole(user.role) || user.profile.status !== "active") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data } = await createAdminClient().from("newsletter_subscribers").select("email, status, source, created_at").order("created_at").limit(100000);
  // Prevent CSV formula injection.
  const esc = (v: string | null) => {
    const s = (v ?? "").replace(/"/g, '""');
    return `"${/^[=+\-@]/.test(s) ? `'${s}` : s}"`;
  };
  const csv = ["email,status,source,subscribed_at", ...(data ?? []).map((r) => [r.email, r.status, r.source, r.created_at].map(esc).join(","))].join("\n");
  await audit(user.id, "newsletter.export", "newsletter", null, { rows: data?.length ?? 0 });
  return new NextResponse(csv, { headers: { ...noStoreHeaders, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="newsletter.csv"' } });
}
