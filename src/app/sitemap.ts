import type { MetadataRoute } from "next";
import { appUrl, isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const staticPages: MetadataRoute.Sitemap = ["", "/products", "/categories", "/membership", "/reviews"].map((p) => ({ url: `${base}${p}`, changeFrequency: "daily", priority: p ? 0.8 : 1 }));
  if (!isSupabaseConfigured()) return staticPages;
  const db = createPublicClient();
  const [{ data: products }, { data: cats }, { data: pages }] = await Promise.all([
    db.from("products").select("slug, updated_at").eq("status", "published").limit(5000),
    db.from("categories").select("slug, updated_at").eq("is_active", true),
    db.from("pages").select("slug, updated_at").eq("is_published", true),
  ]);
  return [
    ...staticPages,
    ...(products ?? []).map((p) => ({ url: `${base}/products/${p.slug}`, lastModified: p.updated_at, changeFrequency: "weekly" as const, priority: 0.9 })),
    ...(cats ?? []).map((c) => ({ url: `${base}/categories/${c.slug}`, lastModified: c.updated_at, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...(pages ?? []).map((p) => ({ url: `${base}/pages/${p.slug}`, lastModified: p.updated_at, changeFrequency: "monthly" as const, priority: 0.3 })),
  ];
}
