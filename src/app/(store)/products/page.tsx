import type { Metadata } from "next";
import { Breadcrumbs, CatalogView } from "@/components/products/catalog-view";
import { catalogFilterSchema } from "@/lib/data/catalog";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string>> }): Promise<Metadata> {
  const sp = await searchParams;
  return {
    title: sp.q ? `Search: ${sp.q.slice(0, 60)}` : "All products",
    description: "Browse premium source code, SaaS templates, WordPress themes, plugins and more.",
    alternates: { canonical: "/products" },
    robots: sp.q ? { index: false, follow: true } : undefined,
  };
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = catalogFilterSchema.parse(await searchParams);
  return (
    <div className="container-page py-8">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Products" }]} />
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{filters.q ? "Search results" : "All products"}</h1>
      <CatalogView filters={filters} basePath="/products" />
    </div>
  );
}
