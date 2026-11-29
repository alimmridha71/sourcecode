import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/products/catalog-view";
import { TextContent } from "@/components/ui/text-content";
import { Card } from "@/components/ui/misc";
import { getPage } from "@/lib/data/catalog";
import { formatDate } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getPage((await params).slug);
  if (!page) return { title: "Not found" };
  return { title: page.title, description: page.seo_description ?? undefined, alternates: { canonical: `/pages/${page.slug}` } };
}

export default async function CmsPage({ params }: Props) {
  const page = await getPage((await params).slug);
  if (!page) notFound();
  return (
    <div className="container-page max-w-3xl py-10">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: page.title }]} />
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{page.title}</h1>
      <Card className="p-6 sm:p-8">
        <TextContent text={page.content} />
        <p className="mt-6 text-xs text-muted">Last updated {formatDate(page.updated_at)}</p>
      </Card>
    </div>
  );
}
