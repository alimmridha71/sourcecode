import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { ProductGrid } from "@/components/products/product-card";
import { EmptyState, Pagination } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { getCategories, getCategoryCounts, getFilterFacets, listProducts, type CatalogFilters } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency } from "@/lib/i18n";

const sorts = [
  ["newest", "Newest"],
  ["popular", "Most popular"],
  ["rating", "Top rated"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
] as const;

export async function CatalogView({ filters, basePath, lockedCategory }: { filters: CatalogFilters; basePath: string; lockedCategory?: string }) {
  const [result, categories, facets, settings, currency, counts] = await Promise.all([listProducts(filters), getCategories(), getFilterFacets(), getSettings(), getDisplayCurrency(), getCategoryCounts()]);
  const roots = categories.filter((c) => !c.parent_id);

  const hrefFor = (page: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "" && k !== "page" && !(lockedCategory && k === "category")) sp.set(k, String(v));
    if (page > 1) sp.set("page", String(page));
    const s = sp.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
      <aside aria-label="Filters">
        <details className="group rounded-xl border border-line bg-white lg:pointer-events-auto" open>
          <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-semibold lg:cursor-default [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-4" aria-hidden /> Filters
          </summary>
          <form action={basePath} method="get" className="space-y-5 border-t border-line p-4 text-sm">
            {filters.q ? <input type="hidden" name="q" value={filters.q} /> : null}
            {!lockedCategory ? (
              <fieldset>
                <legend className="mb-2 font-semibold">Category</legend>
                <select name="category" defaultValue={filters.category ?? ""} className="h-10 w-full rounded-lg border border-line bg-white px-2">
                  <option value="">All categories</option>
                  {roots.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name} ({counts[c.id] ?? 0})
                    </option>
                  ))}
                </select>
              </fieldset>
            ) : null}
            <fieldset>
              <legend className="mb-2 font-semibold">Price (৳)</legend>
              <div className="flex items-center gap-2">
                <input name="min" type="number" min={0} inputMode="numeric" placeholder="Min" defaultValue={filters.min ?? ""} className="h-10 w-full rounded-lg border border-line px-2" aria-label="Minimum price" />
                <span className="text-muted">–</span>
                <input name="max" type="number" min={0} inputMode="numeric" placeholder="Max" defaultValue={filters.max ?? ""} className="h-10 w-full rounded-lg border border-line px-2" aria-label="Maximum price" />
              </div>
            </fieldset>
            {facets.tech.length ? (
              <fieldset>
                <legend className="mb-2 font-semibold">Technology</legend>
                <select name="tech" defaultValue={filters.tech ?? ""} className="h-10 w-full rounded-lg border border-line bg-white px-2">
                  <option value="">Any</option>
                  {facets.tech.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </fieldset>
            ) : null}
            {facets.types.length ? (
              <fieldset>
                <legend className="mb-2 font-semibold">Product type</legend>
                <select name="type" defaultValue={filters.type ?? ""} className="h-10 w-full rounded-lg border border-line bg-white px-2">
                  <option value="">Any</option>
                  {facets.types.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/-/g, " ")}
                    </option>
                  ))}
                </select>
              </fieldset>
            ) : null}
            <fieldset>
              <legend className="mb-2 font-semibold">Rating</legend>
              <select name="rating" defaultValue={filters.rating ?? ""} className="h-10 w-full rounded-lg border border-line bg-white px-2">
                <option value="">Any rating</option>
                {[4, 3, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}★ &amp; up
                  </option>
                ))}
              </select>
            </fieldset>
            <fieldset className="space-y-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="featured" value="1" defaultChecked={filters.featured === "1"} className="accent-brand-600" /> Featured only
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="membership" value="1" defaultChecked={filters.membership === "1"} className="accent-brand-600" /> Included in membership
              </label>
            </fieldset>
            <input type="hidden" name="sort" value={filters.sort} />
            <div className="flex gap-2">
              <Button type="submit" className="flex-1">
                Apply
              </Button>
              <Link href={basePath} className="inline-flex h-10 items-center rounded-lg border border-line px-3 font-medium hover:bg-brand-50">
                Reset
              </Link>
            </div>
          </form>
        </details>
      </aside>

      <div>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted" aria-live="polite">
            {result.total} {result.total === 1 ? "product" : "products"}
            {filters.q ? (
              <>
                {" "}
                for “<span className="font-semibold text-ink">{filters.q}</span>”
              </>
            ) : null}
          </p>
          <nav aria-label="Sort" className="flex flex-wrap gap-1.5">
            {sorts.map(([value, label]) => {
              const sp = new URLSearchParams();
              for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "" && k !== "page" && k !== "sort" && !(lockedCategory && k === "category")) sp.set(k, String(v));
              sp.set("sort", value);
              return (
                <Link
                  key={value}
                  href={`${basePath}?${sp}`}
                  aria-current={filters.sort === value ? "true" : undefined}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${filters.sort === value ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-brand-50"}`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
        {result.items.length ? (
          <ProductGrid products={result.items} currency={currency} usdRate={settings.currency.usd_rate} cols={3} />
        ) : (
          <EmptyState title="No products match your filters" description="Try removing a filter or searching for something else." action={<Link href={basePath} className="font-semibold text-brand-700">Clear filters</Link>} />
        )}
        <Pagination page={result.page} pages={result.pages} hrefFor={hrefFor} />
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.href })),
  };
  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 ? <span aria-hidden>/</span> : null}
            {it.href && i < items.length - 1 ? (
              <Link href={it.href} className="hover:text-brand-700">
                {it.name}
              </Link>
            ) : (
              <span aria-current={i === items.length - 1 ? "page" : undefined} className="text-ink">
                {it.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
