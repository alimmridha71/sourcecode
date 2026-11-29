import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, CatalogView } from "@/components/products/catalog-view";
import { catalogFilterSchema, getCategories } from "@/lib/data/catalog";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) return { title: "Category not found" };
  return {
    title: `${cat.name} — source code & templates`,
    description: cat.description ?? `Browse ${cat.name} products.`,
    alternates: { canonical: `/categories/${cat.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const cats = await getCategories();
  const cat = cats.find((c) => c.slug === slug);
  if (!cat) notFound();
  const parent = cat.parent_id ? cats.find((c) => c.id === cat.parent_id) : null;
  const filters = catalogFilterSchema.parse({ ...(await searchParams), category: slug });
  return (
    <div className="container-page py-8">
      <Breadcrumbs
        items={[{ name: "Home", href: "/" }, { name: "Categories", href: "/categories" }, ...(parent ? [{ name: parent.name, href: `/categories/${parent.slug}` }] : []), { name: cat.name }]}
      />
      <h1 className="text-3xl font-bold tracking-tight">{cat.name}</h1>
      {cat.description ? <p className="mb-6 mt-2 max-w-2xl text-muted">{cat.description}</p> : <div className="mb-6" />}
      <CatalogView filters={filters} basePath={`/categories/${slug}`} lockedCategory={slug} />
    </div>
  );
}
