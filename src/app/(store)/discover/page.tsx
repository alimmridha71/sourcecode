import Link from "next/link";
import { Heart, Package, Search, Sparkles, Users } from "lucide-react";
import { CREATOR_CATEGORIES, getDiscoverCreators } from "@/lib/data/creators";
import { listProducts } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency, getLocale } from "@/lib/i18n";
import { CreatorCard } from "@/components/creator/creator-card";
import { ProductCard } from "@/components/products/product-card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = {
  alternates: { canonical: "/discover" },
  title: "Discover Creators & Digital Products",
  description: "Explore talented creators, digital products, source code, templates, and support your favorite makers on SourceKori.",
};

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; tab?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  const query = sp.q?.trim() ?? "";
  const category = sp.category ?? "all";
  const tab = sp.tab === "creators" || sp.tab === "products" ? sp.tab : "all";
  const sort = sp.sort === "newest" || sp.sort === "popular" ? sp.sort : "featured";

  const [creators, productsRes, settings, currency, locale] = await Promise.all([
    tab === "products" ? Promise.resolve([]) : getDiscoverCreators({ query, category, sort, limit: 24 }),
    tab === "creators"
      ? Promise.resolve({ items: [], total: 0 })
      : listProducts({
          q: query || undefined,
          sort: sort === "popular" ? "popular" : "newest",
          page: 1,
        }),
    getSettings(),
    getDisplayCurrency(),
    getLocale(),
  ]);

  const buildUrl = (next: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { q: query || undefined, category: category === "all" ? undefined : category, tab: tab === "all" ? undefined : tab, sort: sort === "featured" ? undefined : sort, ...next };
    for (const [k, v] of Object.entries(merged)) {
      if (v) params.set(k, v);
    }
    const qs = params.toString();
    return qs ? `/discover?${qs}` : "/discover";
  };

  return (
    <div className="min-h-dvh bg-surface pb-16">
      {/* SupportKori-style Discover Hero (clean white + centered serif heading + wrapped pills) */}
      <section className="bg-white pb-6 pt-10 sm:pt-14">
        <div className="container-page text-center">
          <h1 className="mx-auto font-serif text-4xl font-bold tracking-tight text-ink sm:text-5xl">
            Discover
          </h1>
          <p className="mx-auto mt-2 text-sm text-muted sm:text-base">
            Tools and assets you&apos;ll love
          </p>

          {/* Centered wrapped Category Pills (exact SupportKori style) */}
          <div className="mx-auto mt-7 flex max-w-4xl flex-wrap items-center justify-center gap-2.5">
            <Link
              href={buildUrl({ category: undefined })}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                category === "all"
                  ? "border-ink bg-zinc-100 text-ink"
                  : "border-line bg-white text-ink-soft hover:border-ink/40",
              )}
            >
              All
            </Link>
            {CREATOR_CATEGORIES.map((c) => (
              <Link
                key={c}
                href={buildUrl({ category: c })}
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-medium transition",
                  category === c
                    ? "border-ink bg-zinc-100 text-ink"
                    : "border-line bg-white text-ink-soft hover:border-ink/40",
                )}
              >
                {c}
              </Link>
            ))}
          </div>

          {/* SupportKori-style highlight pill */}
          <div className="mt-5 flex justify-center">
            <Link
              href="/account/creator"
              className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-5 py-2 text-sm font-semibold text-violet-700 shadow-xs transition hover:border-violet-400 hover:bg-violet-50/50"
            >
              <Sparkles className="size-4" aria-hidden />
              Sell digital products — earn commission
            </Link>
          </div>
        </div>
      </section>

      {/* Tabs & Sort */}
      <section className="container-page mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full border border-line bg-white p-1 shadow-xs">
            {[
              { id: "all", label: "All" },
              { id: "creators", label: "Creators" },
              { id: "products", label: "Digital Products" },
            ].map((t) => (
              <Link
                key={t.id}
                href={buildUrl({ tab: t.id === "all" ? undefined : t.id })}
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-semibold transition",
                  tab === t.id ? "bg-ink text-white" : "text-muted hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Sort:</span>
            {(["featured", "popular", "newest"] as const).map((s) => (
              <Link
                key={s}
                href={buildUrl({ sort: s === "featured" ? undefined : s })}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition",
                  sort === s ? "bg-[#ffdd00] text-ink" : "border border-line bg-white text-muted hover:text-ink",
                )}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Creators Section */}
      {tab !== "products" ? (
        <section className="container-page mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xl font-extrabold text-ink">
              <Users className="size-5 text-amber-500" aria-hidden /> Creators
            </h2>
            <span className="text-xs font-medium text-muted">{creators.length} creators found</span>
          </div>

          {creators.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white p-10 text-center">
              <Heart className="mx-auto size-9 text-amber-400" aria-hidden />
              <p className="mt-2 font-bold text-ink">No creators matched your filter</p>
              <p className="mt-1 text-sm text-muted">Be the first creator in this category and start selling digital products!</p>
              <Link href="/account/creator" className={cn(buttonVariants(), "mt-4 bg-amber-400 text-ink hover:bg-amber-500")}>
                Become a Creator
              </Link>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {creators.map((c) => (
                <CreatorCard key={c.id} creator={c} />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Digital Products Section */}
      {tab !== "creators" ? (
        <section className="container-page mt-12">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xl font-extrabold text-ink">
              <Package className="size-5 text-brand-600" aria-hidden /> Digital Products
            </h2>
            <Link href="/products" className="text-sm font-semibold text-brand-700 hover:underline">
              Full catalog →
            </Link>
          </div>

          {productsRes.items.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white p-10 text-center text-sm text-muted">
              No digital products found for this search.
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {productsRes.items.map((p) => (
                <ProductCard key={p.id} p={p} currency={currency} usdRate={settings.currency.usd_rate} locale={locale} />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
