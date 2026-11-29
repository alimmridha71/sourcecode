import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/products/catalog-view";
import { VideoGallery } from "@/components/marketing/video-gallery";
import { EmptyState, Stars } from "@/components/ui/misc";
import { createPublicClient } from "@/lib/supabase/public";
import { getRecentReviews } from "@/lib/data/catalog";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: "Reviews & tutorials",
  description: "Video reviews, setup guides and tutorials, plus what customers say about our products.",
  alternates: { canonical: "/reviews" },
};

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  let videos: { id: string; title: string; description: string | null; youtube_id: string; kind: string; products: { title: string; slug: string } | null }[] = [];
  if (isSupabaseConfigured()) {
    let q = createPublicClient().from("video_reviews").select("id, title, description, youtube_id, kind, products(title, slug)").eq("is_active", true);
    if (type && ["review", "tutorial", "setup"].includes(type)) q = q.eq("kind", type);
    const { data } = await q.order("sort_order").order("created_at", { ascending: false });
    videos = data ?? [];
  }
  const written = await getRecentReviews(9);
  const tabs = [
    ["", "All"],
    ["review", "Reviews"],
    ["tutorial", "Tutorials"],
    ["setup", "Setup guides"],
  ];

  return (
    <div className="container-page py-10">
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Reviews" }]} />
      <div className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Reviews <span className="brand-gradient-text">&amp; tutorials</span>
        </h1>
        <p className="mt-2 text-muted">Watch real walkthroughs before you buy, and learn how to install and customise each product.</p>
      </div>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Video type">
        {tabs.map(([v, l]) => (
          <Link
            key={v}
            href={v ? `/reviews?type=${v}` : "/reviews"}
            aria-current={(type ?? "") === v ? "page" : undefined}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${(type ?? "") === v ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-brand-50"}`}
          >
            {l}
          </Link>
        ))}
      </nav>
      {videos.length ? (
        <VideoGallery videos={videos.map((v) => ({ ...v, product: v.products }))} />
      ) : (
        <EmptyState title="Videos are coming soon" description="We're recording reviews and setup tutorials. Meanwhile, read what customers say below." />
      )}

      {written.length ? (
        <section className="mt-16" aria-labelledby="written">
          <h2 id="written" className="mb-5 text-2xl font-bold tracking-tight">
            What customers say
          </h2>
          <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {written.map((r) => (
              <li key={r.id} className="rounded-xl border border-line bg-white p-5">
                <Stars rating={r.rating} />
                <p className="mt-3 text-sm leading-6 text-ink-soft">{r.body}</p>
                <p className="mt-3 text-sm font-semibold">
                  {r.reviewer_name}
                  {r.is_demo ? <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase text-muted ring-1 ring-line">Demo</span> : null}
                </p>
                {r.products ? (
                  <Link href={`/products/${r.products.slug}`} className="text-xs text-muted hover:text-brand-700">
                    {r.products.title}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
