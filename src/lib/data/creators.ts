import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";

export type PublicCreator = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  bio: string | null;
  support_price: number;
  creator_category: string | null;
  is_verified: boolean;
  is_featured_creator: boolean;
  social_links: Record<string, string | null>;
  created_at: string;
  product_count: number;
  supporter_count: number;
};

export { CREATOR_CATEGORIES } from "@/lib/data/creators-constants";

export async function getDiscoverCreators(opts: {
  query?: string;
  category?: string;
  sort?: "featured" | "newest" | "popular";
  limit?: number;
} = {}): Promise<PublicCreator[]> {
  if (!isSupabaseConfigured()) return [];
  const admin = createAdminClient();
  let q = admin
    .from("profiles")
    .select("id, username, full_name, avatar_url, cover_url, bio, support_price, creator_category, is_verified, is_featured_creator, social_links, created_at")
    .eq("account_type", "creator")
    .eq("status", "active")
    .eq("creator_suspended", false)
    .not("username", "is", null);

  if (opts.category && opts.category !== "all") {
    q = q.eq("creator_category", opts.category);
  }
  if (opts.query?.trim()) {
    const term = opts.query.trim().replace(/[,%()]/g, "");
    if (term) {
      q = q.or(`full_name.ilike.%${term}%,username.ilike.%${term}%,bio.ilike.%${term}%,creator_category.ilike.%${term}%`);
    }
  }
  if (opts.sort === "newest") {
    q = q.order("created_at", { ascending: false });
  } else {
    q = q.order("is_featured_creator", { ascending: false }).order("is_verified", { ascending: false }).order("created_at", { ascending: false });
  }

  const { data: rows } = await q.limit(opts.limit ?? 36);
  if (!rows || rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [{ data: prodCounts }, { data: earnCounts }] = await Promise.all([
    admin.from("products").select("created_by").in("created_by", ids).eq("status", "published"),
    admin.from("creator_earnings").select("creator_id").in("creator_id", ids).eq("status", "available"),
  ]);

  const prodMap: Record<string, number> = {};
  for (const p of prodCounts ?? []) {
    if (p.created_by) prodMap[p.created_by] = (prodMap[p.created_by] ?? 0) + 1;
  }
  const suppMap: Record<string, number> = {};
  for (const e of earnCounts ?? []) {
    suppMap[e.creator_id] = (suppMap[e.creator_id] ?? 0) + 1;
  }

  const list: PublicCreator[] = rows
    .filter((r): r is typeof r & { username: string } => Boolean(r.username))
    .map((r) => ({
      id: r.id,
      username: r.username,
      full_name: r.full_name,
      avatar_url: r.avatar_url,
      cover_url: r.cover_url,
      bio: r.bio,
      support_price: Number(r.support_price ?? 50),
      creator_category: r.creator_category,
      is_verified: Boolean(r.is_verified),
      is_featured_creator: Boolean(r.is_featured_creator),
      social_links: (r.social_links ?? {}) as Record<string, string | null>,
      created_at: r.created_at,
      product_count: prodMap[r.id] ?? 0,
      supporter_count: suppMap[r.id] ?? 0,
    }));

  if (opts.sort === "popular") {
    list.sort((a, b) => b.supporter_count + b.product_count - (a.supporter_count + a.product_count));
  }
  return list;
}

export async function getCreatorByUsername(username: string) {
  if (!isSupabaseConfigured()) return null;
  const admin = createAdminClient();
  const clean = username.trim().toLowerCase();
  const { data: profile } = await admin
    .from("profiles")
    .select("id, username, full_name, avatar_url, cover_url, bio, support_price, creator_category, is_verified, is_featured_creator, creator_suspended, social_links, created_at, account_type, status")
    .ilike("username", clean)
    .maybeSingle();

  if (!profile || profile.status !== "active" || profile.creator_suspended || profile.account_type !== "creator" || !profile.username) {
    return null;
  }

  const [{ data: products }, { data: recentSupports }] = await Promise.all([
    admin
      .from("products")
      .select("id, slug, title, short_description, thumbnail_url, regular_price, sale_price, effective_price, rating_avg, review_count, sales_count, view_count, product_type, tech_stack, is_featured, is_trending, demo_url, published_at, membership_eligible, category_id")
      .eq("created_by", profile.id)
      .eq("status", "published")
      .order("created_at", { ascending: false }),
    admin
      .from("creator_earnings")
      .select("id, supporter_name, supporter_message, gross_amount, currency, earning_type, created_at")
      .eq("creator_id", profile.id)
      .eq("status", "available")
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  return {
    creator: {
      id: profile.id,
      username: profile.username,
      full_name: profile.full_name,
      avatar_url: profile.avatar_url,
      cover_url: profile.cover_url,
      bio: profile.bio,
      support_price: Number(profile.support_price ?? 50),
      creator_category: profile.creator_category,
      is_verified: Boolean(profile.is_verified),
      is_featured_creator: Boolean(profile.is_featured_creator),
      social_links: (profile.social_links ?? {}) as Record<string, string | null>,
      created_at: profile.created_at,
      product_count: products?.length ?? 0,
      supporter_count: recentSupports?.length ?? 0,
    } satisfies PublicCreator,
    products: products ?? [],
    recentSupports: recentSupports ?? [],
  };
}

export async function getCreatorDashboardData(userId: string) {
  const admin = createAdminClient();
  const [{ data: earnings }, { data: payouts }, { data: products }, { data: availRaw }] = await Promise.all([
    admin
      .from("creator_earnings")
      .select("id, order_id, product_id, earning_type, gross_amount, platform_fee_rate, platform_fee, net_amount, currency, status, supporter_name, supporter_message, created_at")
      .eq("creator_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("creator_payouts")
      .select("id, amount, currency, method, account_number, status, reference_id, admin_note, created_at, processed_at")
      .eq("creator_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("products")
      .select("id, slug, title, status, rejection_reason, regular_price, sale_price, effective_price, sales_count, current_version, thumbnail_url, created_at, updated_at")
      .eq("created_by", userId)
      .order("created_at", { ascending: false }),
    admin.rpc("creator_available_balance", { p_creator: userId }),
  ]);

  const activeEarnings = (earnings ?? []).filter((e) => e.status === "available");
  const totalGross = activeEarnings.reduce((s, e) => s + Number(e.gross_amount), 0);
  const totalFee = activeEarnings.reduce((s, e) => s + Number(e.platform_fee), 0);
  const totalNet = activeEarnings.reduce((s, e) => s + Number(e.net_amount), 0);
  const totalWithdrawn = (payouts ?? [])
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + Number(p.amount), 0);
  const pendingPayouts = (payouts ?? [])
    .filter((p) => p.status === "pending" || p.status === "approved")
    .reduce((s, p) => s + Number(p.amount), 0);

  return {
    stats: {
      totalGross,
      totalFee,
      totalNet,
      availableBalance: Math.max(0, Number(availRaw ?? 0)),
      totalWithdrawn,
      pendingPayouts,
      salesCount: activeEarnings.length,
      productCount: products?.length ?? 0,
    },
    earnings: earnings ?? [],
    payouts: payouts ?? [],
    products: products ?? [],
  };
}
