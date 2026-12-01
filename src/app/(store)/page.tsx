import { HomeSection } from "@/components/home/sections";
import { getHomepageSections } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { getDictionary, getDisplayCurrency, getLocale } from "@/lib/i18n";
import { EmptyState } from "@/components/ui/misc";
import { appUrl } from "@/lib/env";


export const metadata = { alternates: { canonical: "/" } };
export default async function HomePage() {
  const [sections, settings, currency, locale, t] = await Promise.all([getHomepageSections(), getSettings(), getDisplayCurrency(), getLocale(), getDictionary()]);
  const ctx = { currency, usdRate: settings.currency.usd_rate, locale, subscribeLabel: t.subscribe };
  const orgLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: settings.brand.name,
    url: appUrl(),
    email: settings.contact.email,
    sameAs: Object.values(settings.social).filter(Boolean),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgLd).replace(/</g, "\\u003c") }} />
      {sections.filter((s) => s.key !== "announcement").length === 0 ? (
        <div className="container-page py-20">
          <EmptyState title="The store has no homepage content yet" description="Connect Supabase and run the seed, or add sections in Admin → Content." />
        </div>
      ) : (
        sections.filter((s) => s.key !== "announcement").map((s) => <HomeSection key={s.id} s={s} ctx={ctx} />)
      )}
    </>
  );
}
