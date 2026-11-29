import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { decideDownloadAccess, type AccessDecision, type AccessMembership } from "@/lib/entitlements";

/** Loads every fact needed for an access decision from the database (service role, server-side). */
export async function resolveDownloadAccess(userId: string, productId: string): Promise<{ decision: AccessDecision; productTitle: string | null }> {
  const db = createAdminClient();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ data: profile }, { data: product }, { data: ent }, { data: mems }] = await Promise.all([
    db.from("profiles").select("status").eq("id", userId).maybeSingle(),
    db.from("products").select("id, title, status, membership_eligible").eq("id", productId).maybeSingle(),
    db.from("entitlements").select("id, status, source, download_limit, downloads_used, expires_at").eq("user_id", userId).eq("product_id", productId).maybeSingle(),
    db
      .from("memberships")
      .select("id, status, expires_at, downloads_used, plan_id, membership_plans(all_eligible_products, daily_download_limit, total_download_limit, membership_products(product_id))")
      .eq("user_id", userId)
      .in("status", ["active", "expired"]),
  ]);
  if (!profile || !product) return { decision: { allowed: false, reason: "not_entitled" }, productTitle: null };

  const memberships: AccessMembership[] = [];
  for (const m of mems ?? []) {
    const { count } = await db.from("download_logs").select("id", { count: "exact", head: true }).eq("membership_id", m.id).gte("created_at", since);
    memberships.push({
      id: m.id,
      status: m.status,
      expires_at: m.expires_at,
      downloads_used: m.downloads_used,
      downloadsLast24h: count ?? 0,
      plan: {
        all_eligible_products: m.membership_plans?.all_eligible_products ?? false,
        includedProductIds: (m.membership_plans?.membership_products ?? []).map((x) => x.product_id),
        daily_download_limit: m.membership_plans?.daily_download_limit ?? null,
        total_download_limit: m.membership_plans?.total_download_limit ?? null,
      },
    });
  }

  const decision = decideDownloadAccess({
    now: new Date(),
    profileStatus: profile.status as "active" | "suspended",
    product: { id: product.id, status: product.status, membership_eligible: product.membership_eligible },
    entitlement: ent,
    memberships,
  });
  return { decision, productTitle: product.title };
}

/** Picks the file to serve: a specific version (if it belongs to the product) or the current one. */
export async function pickProductFile(productId: string, versionId?: string | null) {
  const db = createAdminClient();
  let q = db.from("product_files").select("id, storage_key, file_name, version_id, created_at").eq("product_id", productId).eq("is_active", true);
  if (versionId) {
    q = q.eq("version_id", versionId);
  } else {
    const { data: current } = await db.from("product_versions").select("id").eq("product_id", productId).eq("is_current", true).maybeSingle();
    if (current) {
      const { data: f } = await db
        .from("product_files")
        .select("id, storage_key, file_name, version_id, created_at")
        .eq("product_id", productId)
        .eq("is_active", true)
        .eq("version_id", current.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (f) return f;
    }
  }
  const { data } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data;
}
