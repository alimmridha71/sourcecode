import Link from "next/link";
import { Compass, Sparkles } from "lucide-react";
import { HomeSection } from "@/components/home/sections";
import { CreatorCard } from "@/components/creator/creator-card";
import { getHomepageSections } from "@/lib/data/catalog";
import { getDiscoverCreators } from "@/lib/data/creators";
import { getSettings } from "@/lib/data/settings";
import { getDictionary, getDisplayCurrency, getLocale } from "@/lib/i18n";
import { EmptyState } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { appUrl } from "@/lib/env";


export const metadata = {
  alternates: { canonical: "/" },
  title: "SourceKori — Discover Creators, Source Code & Digital Products",
  description:
    "Buy and download production-ready website source code, SaaS starters, WordPress plugins, and templates in Bangladesh — or launch your creator page to sell digital products and earn commissions.",
};
export default async function HomePage() {
  const [sections, settings, currency, locale, t, featuredCreators] = await Promise.all([
    getHomepageSections(),
    getSettings(),
    getDisplayCurrency(),
    getLocale(),
    getDictionary(),
    getDiscoverCreators({ sort: "featured", limit: 8 }),
  ]);
  const ctx = { currency, usdRate: settings.currency.usd_rate, locale, subscribeLabel: t.subscribe };
  const base = appUrl();
  const orgLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: settings.brand.name,
    url: base,
    email: settings.contact.email,
    logo: `${base}/sourcekori-logo.png`,
    sameAs: Object.values(settings.social).filter(Boolean),
  };
  const webSiteLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: settings.brand.name,
    url: base,
    potentialAction: {
      "@type": "SearchAction",
      target: `${base}/discover?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "What is SourceKori?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "SourceKori is a digital products, source code, and creator marketplace where developers and creators can sell templates, scripts, WordPress plugins, and e-books and receive direct support via bKash, Nagad, SSLCommerz, and Stripe.",
        },
      },
      {
        "@type": "Question",
        name: "Can creators upload digital products and earn commission on SourceKori?",
        acceptedAnswer: {
          "@type": "Answer",
          text: `Yes. Any user can switch to a Creator Account in their dashboard, upload digital products (.zip, .pdf, templates, source code), keep ${100 - settings.creator.platform_fee_percent}% of every sale, and withdraw earnings via bKash, Nagad, Rocket, or Bank Transfer.`,
        },
      },
      {
        "@type": "Question",
        name: "How do buyers receive files after purchase?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Immediately after payment confirmation (or free checkout for ৳0 products), buyers get instant, secure download access and license keys in My Account → My Downloads.",
        },
      },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, "\\u003c") }} />

      {/* SupportKori-style Discover Section at the top of the Homepage */}
      <section className="bg-white pb-8 pt-10 sm:pt-14">
        <div className="container-page text-center">
          <h1 className="mx-auto font-serif text-4xl font-bold tracking-tight text-ink sm:text-5xl">
            {locale === "bn" ? "ডিসকভার" : "Discover"}
          </h1>
          <p className="mx-auto mt-2 text-sm text-muted sm:text-base">
            {locale === "bn" ? "আপনার পছন্দের টুলস ও ডিজিটাল অ্যাসেট" : "Tools and assets you'll love"}
          </p>

          <div className="mx-auto mt-7 flex max-w-4xl flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/discover"
              className="rounded-full border border-ink bg-zinc-100 px-4 py-2 text-sm font-medium text-ink"
            >
              {locale === "bn" ? "সবগুলো" : "All"}
            </Link>
            {[
              "Developers",
              "Designers",
              "SaaS & Scripts",
              "WordPress & Themes",
              "Mobile Apps",
              "AI & Automation",
              "Digital Art & UI",
              "Writers & E-books",
              "Educators",
            ].map((cat) => (
              <Link
                key={cat}
                href={`/discover?category=${encodeURIComponent(cat)}`}
                className="rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-ink-soft transition hover:border-ink/40"
              >
                {cat}
              </Link>
            ))}
          </div>

          <div className="mt-5 flex justify-center">
            <Link
              href="/account/creator"
              className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-5 py-2 text-sm font-semibold text-violet-700 shadow-xs transition hover:border-violet-400 hover:bg-violet-50/50"
            >
              <Sparkles className="size-4" aria-hidden />
              {locale === "bn" ? "ডিজিটাল প্রোডাক্ট বিক্রি করুন — কমিশন আয় করুন" : "Sell digital products — earn commission"}
            </Link>
          </div>
        </div>
      </section>

      {sections.filter((s) => s.key !== "announcement" && s.key !== "hero").length === 0 ? (
        <div className="container-page py-12">
          <EmptyState title="The store has no homepage content yet" description="Connect Supabase and run the seed, or add sections in Admin → Content." />
        </div>
      ) : (
        sections
          .filter((s) => s.key !== "announcement" && s.key !== "hero")
          .map((s) => <HomeSection key={s.id} s={s} ctx={ctx} />)
      )}

      {/* SupportKori-style Featured Creators & Discover CTA */}
      <section className="border-t border-line bg-amber-50/40 py-14">
        <div className="container-page">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                <Compass className="size-3.5" aria-hidden /> Creator Marketplace
              </span>
              <h2 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">
                Discover Creators &amp; Digital Storefronts
              </h2>
              <p className="mt-1 text-sm text-muted">
                Support creators directly or upload your own digital products and earn commissions on every sale.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/discover" className={buttonVariants({ variant: "outline" })}>
                Explore Discover →
              </Link>
              <Link href="/account/creator" className={cn(buttonVariants(), "bg-amber-400 font-bold text-ink hover:bg-amber-500")}>
                <Sparkles className="size-4" aria-hidden /> Start Creator Page
              </Link>
            </div>
          </div>

          {featuredCreators.length > 0 ? (
            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featuredCreators.map((c) => (
                <CreatorCard key={c.id} creator={c} />
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
