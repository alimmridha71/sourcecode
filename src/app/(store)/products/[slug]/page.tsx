import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { headers } from "next/headers";
import { BadgeCheck, CalendarClock, Check, Code2, Crown, Download, Eye, FileArchive, Heart, Infinity as InfinityIcon, LifeBuoy, PlayCircle, ShieldCheck, ShoppingCart, MonitorPlay, Tag, Zap } from "lucide-react";
import { Countdown } from "@/components/marketing/countdown";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { Breadcrumbs } from "@/components/products/catalog-view";
import { Gallery } from "@/components/products/gallery";
import { Price, ProductGrid } from "@/components/products/product-card";
import { ReviewForm } from "@/components/products/review-form";
import { Badge, Card, Stars } from "@/components/ui/misc";
import { TextContent } from "@/components/ui/text-content";
import { addToCartAction } from "@/actions/cart";
import { toggleWishlistAction } from "@/actions/account";
import { getProductBySlug, getProductReviews, getRelatedProducts } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getDisplayCurrency, getLocale } from "@/lib/i18n";
import { appUrl } from "@/lib/env";
import { discountLabelBn, discountPercent, formatDate } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProductBySlug((await params).slug);
  if (!p) return { title: "Product not found" };
  const title = p.seo_title ?? p.title;
  const description = p.seo_description ?? p.short_description;
  const image = p.thumbnail_url ? new URL(p.thumbnail_url, appUrl()).toString() : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { type: "website", title, description, images: image ? [image] : undefined, url: `/products/${p.slug}` },
    twitter: { card: "summary_large_image", title, description, images: image ? [image] : undefined },
  };
}

function youtubeEmbed(url: string | null) {
  if (!url) return null;
  const m = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/.exec(url);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  if (!p) notFound();
  const [reviews, related, settings, currency, locale, user] = await Promise.all([
    getProductReviews(p.id),
    getRelatedProducts(p.id, p.category_id),
    getSettings(),
    getDisplayCurrency(),
    getLocale(),
    getSessionUser(),
  ]);

  let owned = false;
  let canReview = false;
  let wishlisted = false;
  let myReview: { rating: number; title: string | null; body: string; status: string } | null = null;
  if (user) {
    const supabase = await createClient();
    const [{ data: ent }, { data: wl }, { data: rv }] = await Promise.all([
      supabase.from("entitlements").select("id, source").eq("product_id", p.id).eq("status", "active").maybeSingle(),
      supabase.from("wishlists").select("id").eq("product_id", p.id).maybeSingle(),
      supabase.from("reviews").select("rating, title, body, status").eq("product_id", p.id).eq("user_id", user.id).maybeSingle(),
    ]);
    owned = Boolean(ent);
    wishlisted = Boolean(wl);
    myReview = rv;
    canReview = ent?.source === "purchase";
  }

  const reqHeaders = await headers();
  const viewerIp = reqHeaders.get("cf-connecting-ip") ?? reqHeaders.get("x-forwarded-for") ?? "anon";
  after(async () => {
    try {
      if (await rateLimit("search", `view:${p.id}:${viewerIp}`, { limit: 1, windowSeconds: 3600 })) {
        await createAdminClient().rpc("record_product_view", { p_product: p.id });
      }
    } catch {
      /* view counting must never break the page */
    }
  });

  const saleEnds = p.sale_ends_at && new Date(p.sale_ends_at) > new Date() && discountPercent(Number(p.regular_price), p.sale_price == null ? null : Number(p.sale_price)) > 0 ? p.sale_ends_at : null;
  const chips = [
    { Icon: InfinityIcon, label: "Lifetime access" },
    { Icon: BadgeCheck, label: `${p.default_license === "regular" ? "Commercial" : p.default_license} license` },
    ...(p.tech_stack[0] ? [{ Icon: Code2, label: `Built with ${p.tech_stack.slice(0, 2).join(" + ")}` }] : []),
    { Icon: LifeBuoy, label: `${p.support_duration_months} month support` },
    { Icon: Download, label: "Instant download" },
    { Icon: ShieldCheck, label: "Free updates" },
  ];

  const images = [...(p.thumbnail_url ? [{ url: p.thumbnail_url, alt: p.title, sort_order: -1 }] : []), ...p.product_images]
    .sort((a, b) => a.sort_order - b.sort_order)
    .filter((img, i, arr) => arr.findIndex((x) => x.url === img.url) === i);
  const versions = [...p.product_versions].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
  const faq = (Array.isArray(p.faq) ? p.faq : []) as { q: string; a: string }[];
  const off = discountPercent(Number(p.regular_price), p.sale_price == null ? null : Number(p.sale_price));
  const embed = youtubeEmbed(p.video_url);
  const tags = p.product_tags.map((t) => t.tags).filter(Boolean) as { name: string; slug: string }[];

  const ld = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title,
    description: p.short_description,
    image: images.map((i) => new URL(i.url, appUrl()).toString()),
    sku: p.id,
    brand: { "@type": "Brand", name: settings.brand.name },
    category: p.categories?.name,
    offers: {
      "@type": "Offer",
      priceCurrency: "BDT",
      price: Number(p.sale_price ?? p.regular_price).toFixed(2),
      availability: "https://schema.org/InStock",
      url: `${appUrl()}/products/${p.slug}`,
    },
    ...(p.review_count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(p.rating_avg), reviewCount: p.review_count } } : {}),
    ...(reviews.length > 0
      ? {
          review: reviews.slice(0, 5).map((r) => ({
            "@type": "Review",
            author: { "@type": "Person", name: r.reviewer_name },
            reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
            reviewBody: r.body,
            datePublished: r.created_at,
          })),
        }
      : {}),
  };

  return (
    <div className="container-page py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          ...(p.categories ? [{ name: p.categories.name, href: `/categories/${p.categories.slug}` }] : [{ name: "Products", href: "/products" }]),
          { name: p.title },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{p.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
            {p.is_demo ? <Badge tone="warning">DEMO listing</Badge> : null}
            <span className="inline-flex items-center gap-1.5">
              <Stars rating={Number(p.rating_avg)} /> {Number(p.rating_avg).toFixed(1)} ({p.review_count} reviews)
            </span>
            <span className="inline-flex items-center gap-1"><Eye className="size-4" aria-hidden /> {Number(p.view_count).toLocaleString("en-US")} views</span>
            <span>{p.sales_count} sales</span>
            <span>v{p.current_version}</span>
          </div>
          {p.video_url || p.demo_url ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {p.video_url ? (
                <a href="#video" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold hover:bg-brand-50">
                  <MonitorPlay className="size-4 text-red-600" aria-hidden /> Tutorial
                </a>
              ) : null}
              {p.demo_url ? (
                <a href={p.demo_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-soft">
                  <PlayCircle className="size-4" aria-hidden /> Live demo
                </a>
              ) : null}
            </div>
          ) : null}
          <div className="mt-5">
            <Gallery images={images} title={p.title} />
          </div>

          <section className="mt-10" aria-labelledby="desc">
            <h2 id="desc" className="mb-3 text-xl font-bold">
              Description
            </h2>
            <p className="mb-4 text-lg text-ink-soft">{p.short_description}</p>
            <TextContent text={p.description} />
          </section>

          {p.features.length ? (
            <section className="mt-10" aria-labelledby="features">
              <h2 id="features" className="mb-3 text-xl font-bold">
                Features
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {embed ? (
            <section className="mt-10" aria-labelledby="video">
              <h2 id="video" className="mb-3 text-xl font-bold">
                Video tutorial
              </h2>
              <div className="aspect-video overflow-hidden rounded-xl border border-line">
                <iframe src={embed} title={`${p.title} video`} className="size-full" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen />
              </div>
            </section>
          ) : null}

          <section className="mt-10 grid gap-6 md:grid-cols-2">
            {p.requirements ? (
              <Card className="p-5">
                <h2 className="mb-2 font-semibold">Requirements</h2>
                <TextContent text={p.requirements} className="text-sm" />
              </Card>
            ) : null}
            {p.framework_info || p.tech_stack.length ? (
              <Card className="p-5">
                <h2 className="mb-2 font-semibold">Technology</h2>
                {p.framework_info ? <p className="mb-2 text-sm text-ink-soft">{p.framework_info}</p> : null}
                <ul className="flex flex-wrap gap-1.5">
                  {p.tech_stack.map((t) => (
                    <li key={t}>
                      <Link href={`/products?tech=${encodeURIComponent(t)}`} className="rounded bg-brand-50 px-2 py-1 text-xs text-brand-700">
                        {t}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </section>

          {p.installation_guide ? (
            <section className="mt-10" aria-labelledby="install">
              <h2 id="install" className="mb-3 text-xl font-bold">
                Installation
              </h2>
              <Card className="p-5">
                <TextContent text={p.installation_guide} className="text-sm" />
              </Card>
            </section>
          ) : null}

          {versions.length ? (
            <section className="mt-10" aria-labelledby="changelog">
              <h2 id="changelog" className="mb-3 text-xl font-bold">
                Changelog
              </h2>
              <ol className="space-y-3">
                {versions.map((v) => (
                  <li key={v.id} className="rounded-lg border border-line bg-white p-4 text-sm">
                    <p className="font-semibold">
                      v{v.version} {v.is_current ? <Badge tone="brand">current</Badge> : null} <span className="ml-2 font-normal text-muted">{formatDate(v.created_at)}</span>
                    </p>
                    <TextContent text={v.changelog} className="mt-1 text-sm" />
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {faq.length ? (
            <section className="mt-10" aria-labelledby="pfaq">
              <h2 id="pfaq" className="mb-3 text-xl font-bold">
                FAQ
              </h2>
              <div className="divide-y divide-line rounded-xl border border-line bg-white">
                {faq.map((f) => (
                  <details key={f.q} className="p-4">
                    <summary className="cursor-pointer font-medium">{f.q}</summary>
                    <p className="mt-2 text-sm text-muted">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}

          <section className="mt-10" aria-labelledby="reviews">
            <h2 id="reviews" className="mb-3 text-xl font-bold">
              Reviews ({p.review_count})
            </h2>
            {reviews.length ? (
              <ul className="space-y-3">
                {reviews.map((r) => (
                  <li key={r.id} className="rounded-lg border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stars rating={r.rating} />
                      <span className="text-sm font-semibold">{r.title}</span>
                      {r.is_demo ? <Badge>Demo</Badge> : <Badge tone="success">Verified purchase</Badge>}
                    </div>
                    <p className="mt-2 text-sm text-ink-soft">{r.body}</p>
                    <p className="mt-2 text-xs text-muted">
                      {r.reviewer_name} · {formatDate(r.created_at)}
                    </p>
                    {r.admin_response ? <p className="mt-3 rounded-md bg-brand-50 p-3 text-sm text-brand-800">Response from the team: {r.admin_response}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No reviews yet.</p>
            )}
            <div className="mt-6">
              {canReview ? (
                <ReviewForm productId={p.id} existing={myReview} />
              ) : (
                <p className="text-sm text-muted">Only verified purchasers can leave a review.</p>
              )}
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <Price regular={Number(p.regular_price)} sale={p.sale_price == null ? null : Number(p.sale_price)} currency={currency} usdRate={settings.currency.usd_rate} locale={locale} className="text-3xl text-ink" />
              {off > 0 ? <Badge tone="danger" className={locale === "bn" ? "font-bangla text-sm" : "text-sm"}>{locale === "bn" ? discountLabelBn(off) : `${off}% OFF`}</Badge> : null}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-xs font-medium text-ink-soft">
              {chips.map(({ Icon, label }) => (
                <li key={label} className="flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-2 ring-1 ring-line">
                  <Icon className="size-3.5 shrink-0 text-brand-600" aria-hidden /> <span className="capitalize">{label}</span>
                </li>
              ))}
            </ul>
            {saleEnds ? (
              <div className="mt-4 rounded-lg bg-brand-50 p-3">
                <p className={locale === "bn" ? "font-bangla mb-2 text-center text-sm font-semibold text-brand-800" : "mb-2 text-center text-sm font-semibold text-brand-800"}>
                  {locale === "bn" ? "অফার শেষ হবে" : "Offer ends in"}
                </p>
                <div className="flex justify-center">
                  <Countdown endsAt={saleEnds} variant="light" />
                </div>
              </div>
            ) : null}
            {owned ? (
              <div className="mt-5 space-y-2">
                <p className="rounded-lg bg-green-50 p-3 text-sm text-success">You have access to this product.</p>
                <Link href="/account/downloads" className="brand-gradient inline-flex h-12 w-full items-center justify-center rounded-lg font-semibold text-white">
                  Go to My Downloads
                </Link>
              </div>
            ) : (
              <form action={addToCartAction} className="mt-5 space-y-2">
                <input type="hidden" name="productId" value={p.id} />
                <input type="hidden" name="returnTo" value="/cart" />
                {Number(p.sale_price ?? p.regular_price) <= 0 ? (
                  <button name="buyNow" value="1" className="brand-gradient inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-white hover:brightness-95">
                    <Download className="size-4" aria-hidden /> {locale === "bn" ? "ফ্রি ডাউনলোড" : "Free Download"}
                  </button>
                ) : (
                  <>
                    <button name="buyNow" value="1" className="brand-gradient inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold text-white hover:brightness-95">
                      <Zap className="size-4" aria-hidden /> {locale === "bn" ? "এখনই কিনুন" : "Buy now"}
                    </button>
                    <button className="gradient-border inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg font-semibold hover:bg-brand-50">
                      <ShoppingCart className="size-4" aria-hidden /> {locale === "bn" ? "কার্টে যোগ করুন" : "Add to cart"}
                    </button>
                    <Link href="/membership" className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1a0b2e] text-sm font-semibold text-white hover:brightness-125">
                      <Crown className="size-4 text-amber-300" aria-hidden /> Get it with Membership
                    </Link>
                  </>
                )}
              </form>
            )}
            <div className="mt-2 flex gap-2">
              {p.demo_url ? (
                <a href={p.demo_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-sm font-semibold hover:bg-brand-50">
                  <PlayCircle className="size-4" aria-hidden /> Live demo
                </a>
              ) : null}
              <form action={toggleWishlistAction} className="flex-1">
                <input type="hidden" name="productId" value={p.id} />
                <input type="hidden" name="returnTo" value={`/products/${p.slug}`} />
                <button className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-line text-sm font-semibold hover:bg-brand-50" aria-pressed={wishlisted}>
                  <Heart className={`size-4 ${wishlisted ? "fill-accent-500 text-accent-500" : ""}`} aria-hidden /> {wishlisted ? "Saved" : "Wishlist"}
                </button>
              </form>
            </div>
            {p.membership_eligible ? (
              <p className="mt-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-800">
                Included with eligible <Link href="/membership" className="font-semibold underline">memberships</Link>.
              </p>
            ) : null}
          </Card>

          <Card className="mt-4 p-5 text-sm">
            <h2 className="mb-3 font-semibold">What you get</h2>
            <ul className="space-y-2.5">
              {p.included_files.map((f) => (
                <li key={f} className="flex gap-2">
                  <FileArchive className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> {f}
                </li>
              ))}
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> Instant, secure download after verified payment
              </li>
              <li className="flex gap-2">
                <LifeBuoy className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> {p.support_duration_months} months support &amp; updates
              </li>
              <li className="flex gap-2">
                <Tag className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> {p.default_license} license · {p.max_activations} domain{p.max_activations === 1 ? "" : "s"}
                {p.download_limit ? ` · ${p.download_limit} downloads` : ""}
              </li>
              <li className="flex gap-2">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> Version {p.current_version} · updated {formatDate(p.updated_at)}
              </li>
            </ul>
            {p.license_info ? <p className="mt-4 border-t border-line pt-3 text-xs leading-5 text-muted">{p.license_info}</p> : null}
            {tags.length ? (
              <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                {tags.map((t) => (
                  <li key={t.slug}>
                    <Badge>{t.name}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </aside>
      </div>

      {related.length ? (
        <section className="mt-16" aria-labelledby="related">
          <h2 id="related" className="mb-6 text-2xl font-bold tracking-tight">
            Related products
          </h2>
          <ProductGrid products={related} currency={currency} usdRate={settings.currency.usd_rate} />
        </section>
      ) : null}
    </div>
  );
}
