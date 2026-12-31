import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Globe, Heart, Package, Sparkles } from "lucide-react";
import { getCreatorByUsername } from "@/lib/data/creators";
import { getSettings } from "@/lib/data/settings";
import { getSessionUser } from "@/lib/auth/session";
import { getDisplayCurrency } from "@/lib/i18n";
import { availableProviders } from "@/lib/payments/registry";
import { CreatorSupportBox } from "@/components/creator/support-box";
import { ProductCard } from "@/components/products/product-card";
import type { ProductCardData } from "@/lib/data/catalog";
import { appUrl } from "@/lib/env";
import { formatDate, formatMoney } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const data = await getCreatorByUsername(username);
  if (!data) return { title: "Creator not found" };
  return {
    title: `${data.creator.full_name || data.creator.username} (@${data.creator.username})`,
    description: data.creator.bio || `Support ${data.creator.full_name || data.creator.username} and explore their digital products.`,
  };
}

export default async function CreatorStorefrontPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const [data, settings, user, currency] = await Promise.all([
    getCreatorByUsername(username),
    getSettings(),
    getSessionUser(),
    getDisplayCurrency(),
  ]);

  if (!data) notFound();
  const { creator, products, recentSupports } = data;
  const displayName = creator.full_name || creator.username;

  const gateways = availableProviders(settings.payments as Record<string, boolean>);
  const paymentMethods = [
    ...gateways.map((g) => ({ id: g.id, label: g.label })),
    ...(settings.manual_payment.enabled
      ? [
          ...(settings.manual_payment.bkash_number ? [{ id: "bkash_manual", label: "bKash (Manual)" }] : []),
          ...(settings.manual_payment.nagad_number ? [{ id: "nagad_manual", label: "Nagad (Manual)" }] : []),
        ]
      : []),
  ];

  const cardProducts: ProductCardData[] = products.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    short_description: p.short_description,
    thumbnail_url: p.thumbnail_url,
    regular_price: Number(p.regular_price),
    sale_price: p.sale_price !== null ? Number(p.sale_price) : null,
    effective_price: Number(p.effective_price),
    rating_avg: Number(p.rating_avg),
    review_count: p.review_count,
    sales_count: p.sales_count,
    product_type: p.product_type,
    tech_stack: p.tech_stack,
    is_featured: p.is_featured,
    is_trending: p.is_trending,
    is_demo: false,
    demo_url: p.demo_url,
    view_count: p.view_count,
    published_at: p.published_at,
    membership_eligible: p.membership_eligible,
    category_id: p.category_id,
    categories: null,
  }));

  const base = appUrl();
  const profileLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: `${base}/c/${creator.username}`,
    mainEntity: {
      "@type": "Person",
      name: displayName,
      alternateName: `@${creator.username}`,
      description: creator.bio || `Digital creator on SourceKori`,
      image: creator.avatar_url || undefined,
      url: `${base}/c/${creator.username}`,
    },
  };

  return (
    <div className="min-h-dvh bg-surface pb-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(profileLd).replace(/</g, "\\u003c") }} />
      {/* Cover Banner */}
      <div className="h-44 w-full bg-gradient-to-r from-amber-200 via-brand-100 to-pink-100 sm:h-56">
        {creator.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={creator.cover_url} alt="" className="size-full object-cover" />
        ) : null}
      </div>

      {/* Profile Header */}
      <div className="container-page -mt-14">
        <div className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-white bg-amber-100 text-3xl font-extrabold text-amber-900 shadow-md sm:size-28">
                {creator.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={creator.avatar_url} alt={displayName} className="size-full object-cover" />
                ) : (
                  displayName.charAt(0).toUpperCase()
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">{displayName}</h1>
                  {creator.is_verified ? <BadgeCheck className="size-6 text-brand-600" aria-label="Verified" /> : null}
                  {creator.creator_category ? (
                    <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-900">
                      {creator.creator_category}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm font-medium text-muted">@{creator.username}</p>
                {creator.bio ? <p className="mt-2 max-w-2xl text-sm text-ink-soft">{creator.bio}</p> : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {Object.entries(creator.social_links)
                .filter(([, url]) => Boolean(url))
                .map(([key, url]) => (
                  <a
                    key={key}
                    href={url!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold capitalize text-ink hover:border-brand-300"
                  >
                    <Globe className="size-3.5 text-muted" aria-hidden /> {key}
                  </a>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content + Support Box */}
      <div className="container-page mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          {/* Creator's Digital Products */}
          <section>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-extrabold text-ink">
                <Package className="size-5 text-brand-600" aria-hidden /> Digital Products ({cardProducts.length})
              </h2>
            </div>

            {cardProducts.length === 0 ? (
              <div className="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">
                {displayName} hasn&apos;t published any digital products yet. You can still send them support!
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2">
                {cardProducts.map((p) => (
                  <ProductCard key={p.id} p={p} currency={currency} usdRate={settings.currency.usd_rate} />
                ))}
              </div>
            )}
          </section>

          {/* Recent Supporters */}
          <section className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-ink">
              <Heart className="size-5 text-amber-500" aria-hidden /> Recent Supporters &amp; Buyers
            </h2>
            {recentSupports.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Be the first to support {displayName}!</p>
            ) : (
              <div className="mt-4 space-y-3">
                {recentSupports.map((s) => (
                  <div key={s.id} className="rounded-xl border border-line bg-surface/60 p-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-ink">
                        {s.supporter_name || "A supporter"}{" "}
                        <span className="font-normal text-muted">
                          {s.earning_type === "support_tip" ? "sent support" : "purchased a digital product"}
                        </span>
                      </span>
                      <span className="font-bold text-amber-700">{formatMoney(Number(s.gross_amount), "BDT")}</span>
                    </div>
                    {s.supporter_message ? <p className="mt-1.5 text-sm text-ink-soft">&ldquo;{s.supporter_message}&rdquo;</p> : null}
                    <p className="mt-1 text-[11px] text-muted">{formatDate(s.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Support Box */}
        <aside className="lg:sticky lg:top-24 lg:self-start space-y-4">
          {settings.creator.allow_support_tips ? (
            <CreatorSupportBox
              creatorId={creator.id}
              creatorName={displayName}
              supportPrice={creator.support_price}
              paymentMethods={paymentMethods}
              defaultName={user?.profile.full_name ?? ""}
              defaultEmail={user?.email ?? ""}
              defaultPhone={user?.profile.phone ?? ""}
            />
          ) : null}

          <div className="rounded-2xl border border-line bg-white p-5 text-center shadow-[var(--shadow-card)]">
            <Sparkles className="mx-auto size-6 text-amber-500" aria-hidden />
            <p className="mt-2 text-sm font-bold text-ink">Want a page like this?</p>
            <p className="mt-1 text-xs text-muted">Upload digital products &amp; receive support via bKash/Nagad.</p>
            <Link href="/account/creator" className="mt-3 inline-block text-xs font-bold text-brand-700 hover:underline">
              Create your creator page →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
