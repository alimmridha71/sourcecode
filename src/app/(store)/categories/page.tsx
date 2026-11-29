import Link from "next/link";
import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/products/catalog-view";
import { EmptyState } from "@/components/ui/misc";
import { getCategories, getCategoryCounts } from "@/lib/data/catalog";
import { getLocale } from "@/lib/i18n";

export const metadata: Metadata = { title: "Categories", alternates: { canonical: "/categories" } };

export default async function CategoriesPage() {
  const [cats, locale, counts] = await Promise.all([getCategories(), getLocale(), getCategoryCounts()]);
  const roots = cats.filter((c) => !c.parent_id);
  return (
    <div className="container-page py-8">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Categories" }]} />
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Categories</h1>
      {roots.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {roots.map((c) => (
            <li key={c.id} className="rounded-xl border border-line bg-white p-5">
              <Link href={`/categories/${c.slug}`} className="text-lg font-semibold hover:text-brand-700">
                {locale === "bn" && c.name_bn ? c.name_bn : c.name}
              </Link>
              <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{counts[c.id] ?? 0} products</span>
              {c.description ? <p className="mt-1 text-sm text-muted">{c.description}</p> : null}
              {cats.some((s) => s.parent_id === c.id) ? (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {cats
                    .filter((s) => s.parent_id === c.id)
                    .map((s) => (
                      <li key={s.id}>
                        <Link href={`/categories/${s.slug}`} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs text-brand-700">
                          {s.name}
                        </Link>
                      </li>
                    ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No categories yet" />
      )}
    </div>
  );
}
