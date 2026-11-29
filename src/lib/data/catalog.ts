import "server-only";
import { cache } from "react";
import { z } from "zod";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import type { Tables } from "@/types/database";

export const CARD_FIELDS =
  "id, slug, title, short_description, thumbnail_url, regular_price, sale_price, effective_price, tech_stack, product_type, rating_avg, review_count, sales_count, view_count, is_featured, is_trending, is_demo, membership_eligible, demo_url, published_at, categories(name, slug)";

export type ProductCardData = Pick<
  Tables<"products">,
  | "id"
  | "slug"
  | "title"
  | "short_description"
  | "thumbnail_url"
  | "regular_price"
  | "sale_price"
  | "effective_price"
  | "tech_stack"
  | "product_type"
  | "rating_avg"
  | "review_count"
  | "view_count"
  | "sales_count"
  | "is_featured"
  | "is_trending"
  | "is_demo"
  | "membership_eligible"
  | "demo_url"
  | "published_at"
> & { categories: { name: string; slug: string } | null };

export const getCategories = cache(async () => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient().from("categories").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export const catalogFilterSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  category: z.string().trim().max(80).optional().catch(undefined),
  tech: z.string().trim().max(60).optional().catch(undefined),
  type: z.string().trim().max(60).optional().catch(undefined),
  min: z.coerce.number().min(0).optional().catch(undefined),
  max: z.coerce.number().min(0).optional().catch(undefined),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  featured: z.enum(["1"]).optional().catch(undefined),
  membership: z.enum(["1"]).optional().catch(undefined),
  sort: z.enum(["newest", "price_asc", "price_desc", "popular", "rating"]).default("newest").catch("newest"),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
});
export type CatalogFilters = z.infer<typeof catalogFilterSchema>;

export const PAGE_SIZE = 12;

/** Escapes characters that have meaning in PostgREST filters / LIKE patterns. */
function likeSafe(s: string) {
  return s.replace(/[%_\\,()*.:]/g, " ").replace(/\s+/g, " ").trim();
}

export async function listProducts(f: CatalogFilters) {
  if (!isSupabaseConfigured()) return { items: [] as ProductCardData[], total: 0, page: 1, pages: 0 };
  const db = createPublicClient();
  let categoryIds: string[] | null = null;
  if (f.category) {
    const cats = await getCategories();
    const root = cats.find((c) => c.slug === f.category);
    categoryIds = root ? [root.id, ...cats.filter((c) => c.parent_id === root.id).map((c) => c.id)] : [];
  }

  let q = db.from("products").select(CARD_FIELDS, { count: "exact" }).eq("status", "published");
  if (f.q) {
    const term = likeSafe(f.q);
    if (term) q = q.or(`title.ilike.%${term}%,short_description.ilike.%${term}%`);
  }
  if (categoryIds) q = q.in("category_id", categoryIds.length ? categoryIds : ["00000000-0000-0000-0000-000000000000"]);
  if (f.tech) q = q.contains("tech_stack", [f.tech]);
  if (f.type) q = q.eq("product_type", f.type);
  if (f.min !== undefined) q = q.gte("effective_price", f.min);
  if (f.max !== undefined) q = q.lte("effective_price", f.max);
  if (f.rating) q = q.gte("rating_avg", f.rating);
  if (f.featured) q = q.eq("is_featured", true);
  if (f.membership) q = q.eq("membership_eligible", true);

  switch (f.sort) {
    case "price_asc":
      q = q.order("effective_price", { ascending: true });
      break;
    case "price_desc":
      q = q.order("effective_price", { ascending: false });
      break;
    case "popular":
      q = q.order("sales_count", { ascending: false }).order("view_count", { ascending: false });
      break;
    case "rating":
      q = q.order("rating_avg", { ascending: false }).order("review_count", { ascending: false });
      break;
    default:
      q = q.order("published_at", { ascending: false, nullsFirst: false });
  }
  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count } = await q.range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;
  return { items: (data ?? []) as unknown as ProductCardData[], total, page: f.page, pages: Math.ceil(total / PAGE_SIZE) };
}

export const getFilterFacets = cache(async () => {
  if (!isSupabaseConfigured()) return { tech: [] as string[], types: [] as string[] };
  const { data } = await createPublicClient().from("products").select("tech_stack, product_type").eq("status", "published").limit(1000);
  const tech = new Map<string, number>();
  const types = new Set<string>();
  for (const p of data ?? []) {
    p.tech_stack.forEach((t) => tech.set(t, (tech.get(t) ?? 0) + 1));
    types.add(p.product_type);
  }
  return { tech: [...tech.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 30), types: [...types].sort() };
});

export async function productsForSection(content: { filter?: string; limit?: number; categories?: string[] }) {
  if (!isSupabaseConfigured()) return [];
  const db = createPublicClient();
  const limit = Math.min(content.limit ?? 8, 12);
  let q = db.from("products").select(CARD_FIELDS).eq("status", "published");
  switch (content.filter) {
    case "trending":
      q = q.eq("is_trending", true).order("view_count", { ascending: false });
      break;
    case "featured":
      q = q.eq("is_featured", true);
      break;
    case "best_selling":
      q = q.order("sales_count", { ascending: false }).order("rating_avg", { ascending: false });
      break;
    case "category": {
      const cats = await getCategories();
      const ids = cats.filter((c) => content.categories?.includes(c.slug)).map((c) => c.id);
      q = q.in("category_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      break;
    }
    default:
      q = q.order("published_at", { ascending: false });
  }
  const { data } = await q.limit(limit);
  return (data ?? []) as unknown as ProductCardData[];
}

export const getProductBySlug = cache(async (slug: string) => {
  if (!isSupabaseConfigured()) return null;
  const db = createPublicClient();
  const { data } = await db
    .from("products")
    .select("*, categories(id, name, slug), product_images(id, url, alt, sort_order), product_versions(id, version, changelog, is_current, created_at), product_tags(tags(name, slug))")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  return data;
});

export async function getProductReviews(productId: string) {
  const { data } = await createPublicClient()
    .from("reviews")
    .select("id, reviewer_name, rating, title, body, admin_response, created_at, is_demo")
    .eq("product_id", productId)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(30);
  return data ?? [];
}

export async function getRelatedProducts(productId: string, categoryId: string | null) {
  const db = createPublicClient();
  let q = db.from("products").select(CARD_FIELDS).eq("status", "published").neq("id", productId);
  if (categoryId) q = q.eq("category_id", categoryId);
  const { data } = await q.order("sales_count", { ascending: false }).limit(4);
  return (data ?? []) as unknown as ProductCardData[];
}

export async function searchSuggestions(term: string) {
  const t = likeSafe(term);
  if (!t || t.length < 2 || !isSupabaseConfigured()) return [];
  const { data } = await createPublicClient()
    .from("products")
    .select("slug, title, thumbnail_url, effective_price")
    .eq("status", "published")
    .ilike("title", `%${t}%`)
    .order("sales_count", { ascending: false })
    .limit(6);
  return data ?? [];
}

export const getHomepageSections = cache(async () => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient().from("homepage_sections").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export const getFaqs = cache(async () => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient().from("faqs").select("*").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export async function getRecentReviews(limit = 6) {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient()
    .from("reviews")
    .select("id, reviewer_name, rating, title, body, is_demo, products(title, slug)")
    .eq("status", "approved")
    .order("rating", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

export const getPlans = cache(async () => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await createPublicClient().from("membership_plans").select("*, membership_products(product_id)").eq("is_active", true).order("sort_order");
  return data ?? [];
});

export async function getPage(slug: string) {
  if (!isSupabaseConfigured()) return null;
  const { data } = await createPublicClient().from("pages").select("*").eq("slug", slug).eq("is_published", true).maybeSingle();
  return data;
}

/** Published product count per category (a parent category includes its subcategories). */
export const getCategoryCounts = cache(async (): Promise<Record<string, number>> => {
  if (!isSupabaseConfigured()) return {};
  const [{ data: rows }, cats] = await Promise.all([
    createPublicClient().from("products").select("category_id").eq("status", "published").limit(10000),
    getCategories(),
  ]);
  const counts: Record<string, number> = {};
  for (const r of rows ?? []) {
    if (!r.category_id) continue;
    counts[r.category_id] = (counts[r.category_id] ?? 0) + 1;
    const parent = cats.find((c) => c.id === r.category_id)?.parent_id;
    if (parent) counts[parent] = (counts[parent] ?? 0) + 1;
  }
  return counts;
});
