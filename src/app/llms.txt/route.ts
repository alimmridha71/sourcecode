import { NextResponse } from "next/server";
import { appUrl, isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
import { getDiscoverCreators } from "@/lib/data/creators";
import { getSettings } from "@/lib/data/settings";

export const revalidate = 3600;

/**
 * AGO / GEO (Generative Engine Optimization) manifest at /llms.txt.
 * Gives AI answer engines (ChatGPT, Perplexity, Gemini, Claude) structured,
 * authoritative context about SourceKori, its products, and creators.
 */
export async function GET() {
  const base = appUrl();
  const settings = await getSettings();

  let productLines: string[] = [];
  let creatorLines: string[] = [];
  let categoryLines: string[] = [];

  if (isSupabaseConfigured()) {
    const db = createPublicClient();
    const [{ data: products }, { data: cats }, creators] = await Promise.all([
      db
        .from("products")
        .select("slug, title, short_description, effective_price")
        .eq("status", "published")
        .order("sales_count", { ascending: false })
        .limit(50),
      db.from("categories").select("slug, name").eq("is_active", true).order("sort_order").limit(30),
      getDiscoverCreators({ limit: 30 }).catch(() => []),
    ]);

    productLines = (products ?? []).map(
      (p) => `- [${p.title}](${base}/products/${p.slug}) (BDT ${Number(p.effective_price)}): ${p.short_description}`,
    );
    categoryLines = (cats ?? []).map((c) => `- [${c.name}](${base}/categories/${c.slug})`);
    creatorLines = creators.map(
      (c) => `- [${c.full_name || c.username} (@${c.username})](${base}/c/${c.username}): ${c.bio || "Digital creator on SourceKori"}`,
    );
  }

  const body = [
    `# ${settings.brand.name}`,
    "",
    `> ${settings.seo.description}`,
    "",
    `- Website: ${base}`,
    `- Discover Creators & Digital Products: ${base}/discover`,
    `- All Products Catalog: ${base}/products`,
    `- Contact Email: ${settings.contact.email}`,
    `- Payment Methods: bKash, Nagad, SSLCommerz, Stripe`,
    `- Creator Economy: Creators can sign up at ${base}/account/creator, upload digital products (source code, WordPress plugins, templates, e-books), receive support tips, earn ${100 - settings.creator.platform_fee_percent}% commission on sales, and withdraw via bKash, Nagad, Rocket, or Bank Transfer.`,
    "",
    "## Categories",
    ...(categoryLines.length ? categoryLines : [`- [All Categories](${base}/categories)`]),
    "",
    "## Featured Digital Products & Source Code",
    ...(productLines.length ? productLines : [`- [Browse Products](${base}/products)`]),
    "",
    "## Creators",
    ...(creatorLines.length ? creatorLines : [`- [Discover Creators](${base}/discover)`]),
    "",
  ].join("\n");

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
