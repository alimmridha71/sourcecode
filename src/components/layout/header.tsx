import Link from "next/link";
import { ChevronDown, LayoutDashboard, ShieldCheck, ShoppingCart, UserRound } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { SearchBox } from "@/components/layout/search-box";
import { MobileNav } from "@/components/layout/mobile-nav";
import { getSettings } from "@/lib/data/settings";
import { getCategories, getCategoryCounts, getHomepageSections } from "@/lib/data/catalog";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";
import { cartCount } from "@/lib/commerce/cart";
import { getDictionary, getDisplayCurrency, getLocale } from "@/lib/i18n";
import { setPreferenceAction } from "@/actions/cart";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function Header({ hideAnnouncement = false }: { hideAnnouncement?: boolean } = {}) {
  const counts = await getCategoryCounts();
  const [settings, categories, user, count, t, locale, currency, sections] = await Promise.all([
    getSettings(),
    getCategories(),
    getSessionUser(),
    cartCount().catch(() => 0),
    getDictionary(),
    getLocale(),
    getDisplayCurrency(),
    getHomepageSections(),
  ]);
  const roots = categories.filter((c) => !c.parent_id);
  const announcement = sections.find((s) => s.key === "announcement");
  const ann = (announcement?.content ?? {}) as { text?: string; link?: string; link_label?: string };
  const catName = (c: (typeof roots)[number]) => (locale === "bn" && c.name_bn ? c.name_bn : c.name);

  return (
    <>
      {ann.text && !hideAnnouncement ? (
        <div className="brand-gradient px-4 py-2 text-center text-xs font-medium text-white sm:text-sm">
          {ann.text}{" "}
          {ann.link ? (
            <Link href={ann.link} className="underline underline-offset-2">
              {ann.link_label ?? "Learn more"}
            </Link>
          ) : null}
        </div>
      ) : null}
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center gap-4 lg:h-20 lg:gap-6">
          <MobileNav
            categories={roots.map((c) => ({ name: catName(c), slug: c.slug }))}
            labels={{ products: t.products, membership: t.membership, categories: t.categories, account: user ? t.account : t.login }}
            accountHref={user ? "/account" : "/login"}
          />
          <Logo name={settings.brand.name} tagline={settings.brand.tagline} logoUrl={settings.brand.logo_url} />

          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
            <details className="group relative">
              <summary className="flex cursor-pointer list-none items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold hover:text-brand-600 [&::-webkit-details-marker]:hidden">
                {t.categories} <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="absolute left-0 top-full z-50 mt-2 grid w-[520px] grid-cols-2 gap-1 rounded-xl border border-line bg-white p-3 shadow-[var(--shadow-card-hover)]">
                {roots.map((c) => (
                  <Link key={c.id} href={`/categories/${c.slug}`} className="flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-brand-50 hover:text-brand-700">
                    <span>{catName(c)}</span>
                    <span className="rounded-full bg-surface px-2 text-xs text-muted">{counts[c.id] ?? 0}</span>
                  </Link>
                ))}
                <Link href="/categories" className="col-span-2 mt-1 rounded-lg border-t border-line px-3 pt-3 text-sm font-semibold text-brand-700">
                  {t.allCategories} →
                </Link>
              </div>
            </details>
            <Link href="/discover" className="rounded-lg px-3 py-2 text-sm font-bold text-amber-700 hover:bg-amber-50 hover:text-amber-800">
              {locale === "bn" ? "ডিসকভার" : "Discover"}
            </Link>
            <Link href="/products" className="rounded-lg px-3 py-2 text-sm font-semibold hover:text-brand-600">
              {t.products}
            </Link>
            <Link href="/membership" className="rounded-lg px-3 py-2 text-sm font-semibold hover:text-brand-600">
              {t.membership}
            </Link>
            <Link href="/reviews" className="rounded-lg px-3 py-2 text-sm font-semibold hover:text-brand-600">
              {locale === "bn" ? "রিভিউ" : "Reviews"}
            </Link>
          </nav>

          <SearchBox placeholder={t.search} className="hidden flex-1 lg:block" />

          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <form action={setPreferenceAction} className="hidden items-center gap-1 xl:flex">
              <button name="lang" value={locale === "en" ? "bn" : "en"} className="rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-brand-50 hover:text-brand-700" aria-label={t.language}>
                {locale === "en" ? "বাংলা" : "EN"}
              </button>
              <button name="currency" value={currency === "BDT" ? "USD" : "BDT"} className="rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-brand-50 hover:text-brand-700" aria-label={t.currency}>
                {currency === "BDT" ? "৳ BDT" : "$ USD"}
              </button>
            </form>
            <Link href="/cart" className="relative grid size-11 place-items-center rounded-lg border border-line hover:border-brand-200" aria-label={`${t.cart} (${count})`}>
              <ShoppingCart className="size-5" aria-hidden />
              {count > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-semibold text-white">{count}</span>
              ) : null}
            </Link>
            {user ? (
              <>
                {isAdminRole(user.role) ? (
                  <Link href="/admin" className={cn(buttonVariants({ variant: "outline" }), "hidden h-11 sm:inline-flex")}>
                    <ShieldCheck aria-hidden /> {t.admin}
                  </Link>
                ) : null}
                <Link href="/account" className={cn(buttonVariants(), "h-11")} aria-label={t.account}>
                  <LayoutDashboard aria-hidden /> <span className="hidden sm:inline">{t.account}</span>
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className={cn(buttonVariants({ variant: "outline" }), "hidden h-11 sm:inline-flex")}>
                  {t.login}
                </Link>
                <Link href="/register" className={cn(buttonVariants(), "h-11")} aria-label={t.register}>
                  <UserRound aria-hidden /> <span className="hidden sm:inline">{t.register}</span>
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="container-page pb-3 lg:hidden">
          <SearchBox placeholder={t.search} />
        </div>
      </header>
    </>
  );
}
