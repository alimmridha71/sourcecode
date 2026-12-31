import type { MetadataRoute } from "next";
import { appUrl, isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
import { getDiscoverCreators } from "@/lib/data/creators";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${base}`, changeFrequency: "daily", priority: 1.0 },
    { url: `${base}/discover`, changeFrequency: "daily", priority: 0.95 },
    { url: `${base}/products`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/categories`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/membership`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/reviews`, changeFrequency: "weekly", priority: 0.7 },
  ];
  if (!isSupabaseConfigured()) return staticPages;
  const db = createPublicClient();
  const [{ data: products }, { data: cats }, { data: pages }, creators] = await Promise.all([
    db.from("products").select("slug, updated_at").eq("status", "published").limit(5000),
    db.from("categories").select("slug, updated_at").eq("is_active", true),
    db.from("pages").select("slug, updated_at").eq("is_published", true),
    getDiscoverCreators({ limit: 500 }).catch(() => []),
  ]);
  return [
    ...staticPages,
    ...(products ?? []).map((p) => ({ url: `${base}/products/${p.slug}`, lastModified: p.updated_at, changeFrequency: "weekly" as const, priority: 0.9 })),
    ...creators.map((c) => ({ url: `${base}/c/${c.username}`, changeFrequency: "weekly" as const, priority: 0.85 })),
    ...(cats ?? []).map((c) => ({ url: `${base}/categories/${c.slug}`, lastModified: c.updated_at, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...(pages ?? []).map((p) => ({ url: `${base}/pages/${p.slug}`, lastModified: p.updated_at, changeFrequency: "monthly" as const, priority: 0.3 })),
  ];
}
