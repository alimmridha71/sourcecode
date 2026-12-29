import Link from "next/link";
import { Compass, Heart, Package, Search, Sparkles, Users } from "lucide-react";
import { CREATOR_CATEGORIES, getDiscoverCreators } from "@/lib/data/creators";
import { listProducts } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency } from "@/lib/i18n";
import { CreatorCard } from "@/components/creator/creator-card";
import { ProductCard } from "@/components/products/product-card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Discover Creators & Digital Products",
  description: "Explore talented creators, digital products, source code, templates, and support your favorite makers.",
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

  const [creators, productsRes, settings, currency] = await Promise.all([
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
      {/* SupportKori-style Discover Hero */}
      <section className="border-b border-line bg-gradient-to-b from-amber-50/80 via-white to-white py-10 sm:py-14">
        <div className="container-page text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-100/70 px-3.5 py-1 text-xs font-bold text-amber-900">
            <Compass className="size-3.5" aria-hidden /> Discover Creators &amp; Digital Storefronts
          </span>
          <h1 className="mx-auto mt-4 max-w-3xl text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
            Explore the best creators, digital products &amp; tools
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-muted sm:text-base">
            Support your favorite developers, designers, and educators — or launch your own creator page to sell digital products and earn commissions.
          </p>

          {/* Search bar */}
          <form action="/discover" method="get" className="mx-auto mt-7 flex max-w-2xl items-center gap-2 rounded-full border border-line bg-white p-1.5 shadow-[var(--shadow-card)]">
            {tab !== "all" ? <input type="hidden" name="tab" value={tab} /> : null}
            {category !== "all" ? <input type="hidden" name="category" value={category} /> : null}
            <Search className="ml-3 size-5 shrink-0 text-muted" aria-hidden />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search creators, templates, scripts, e-books..."
              className="h-10 flex-1 bg-transparent px-2 text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            <button
              type="submit"
              className="h-10 rounded-full bg-amber-400 px-6 text-sm font-bold text-ink transition hover:bg-amber-500"
            >
              Search
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link href="/account/creator" className={cn(buttonVariants(), "rounded-full bg-ink px-5 text-white hover:bg-ink/90")}>
              <Sparkles className="size-4 text-amber-400" aria-hidden /> Start my creator page
            </Link>
            <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}>
              Browse all products
            </Link>
          </div>
        </div>
      </section>

      {/* Filters & Category Pills */}
      <section className="container-page mt-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Tabs */}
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

          {/* Sort */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Sort:</span>
            {(["featured", "popular", "newest"] as const).map((s) => (
              <Link
                key={s}
                href={buildUrl({ sort: s === "featured" ? undefined : s })}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition",
                  sort === s ? "bg-amber-100 text-amber-950" : "bg-white text-muted hover:text-ink border border-line",
                )}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex gap-2 overflow-x-auto pb-2">
          <Link
            href={buildUrl({ category: undefined })}
            className={cn(
              "shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold transition",
              category === "all"
                ? "border-amber-400 bg-amber-400 text-ink"
                : "border-line bg-white text-ink-soft hover:border-ink/30",
            )}
          >
            All Categories
          </Link>
          {CREATOR_CATEGORIES.map((c) => (
            <Link
              key={c}
              href={buildUrl({ category: c })}
              className={cn(
                "shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold transition",
                category === c
                  ? "border-amber-400 bg-amber-400 text-ink"
                  : "border-line bg-white text-ink-soft hover:border-ink/30",
              )}
            >
              {c}
            </Link>
          ))}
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
                <ProductCard key={p.id} p={p} currency={currency} usdRate={settings.currency.usd_rate} />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
