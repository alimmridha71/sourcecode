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
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="container-page flex h-16 items-center justify-between gap-4 lg:h-20 lg:gap-6">
          <div className="flex items-center gap-3">
            <MobileNav
              categories={roots.map((c) => ({ name: catName(c), slug: c.slug }))}
              labels={{ products: t.products, membership: t.membership, categories: t.categories, account: user ? t.account : t.login }}
              accountHref={user ? "/account" : "/login"}
            />
            <Logo name={settings.brand.name} tagline="Buy • Download • Grow" logoUrl={settings.brand.logo_url} />
          </div>

          {/* SupportKori-style pill search bar */}
          <form
            action="/discover"
            method="get"
            className="hidden max-w-xl flex-1 items-center rounded-full border-2 border-ink bg-white p-1 pl-4 lg:flex"
          >
            <input
              type="search"
              name="q"
              placeholder="Search for anything"
              className="h-9 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-[#ffdd00] text-ink transition hover:bg-[#f5d000]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-4" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </button>
          </form>

          <div className="flex items-center gap-3 sm:gap-4">
            <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
              <Link href="/discover" className="rounded-lg px-2.5 py-2 text-sm font-semibold text-ink hover:bg-zinc-100">
                {locale === "bn" ? "ডিসকভার" : "Discover"}
              </Link>
              <Link href="/account/creator" className="rounded-lg px-2.5 py-2 text-sm font-semibold text-ink hover:bg-zinc-100">
                {locale === "bn" ? "বিক্রি শুরু করুন" : "Start selling"}
              </Link>
            </nav>

            <form action={setPreferenceAction} className="hidden items-center gap-1 xl:flex">
              <button name="lang" value={locale === "en" ? "bn" : "en"} className="rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-zinc-100 hover:text-ink" aria-label={t.language}>
                {locale === "en" ? "বাংলা" : "EN"}
              </button>
              <button name="currency" value={currency === "BDT" ? "USD" : "BDT"} className="rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-zinc-100 hover:text-ink" aria-label={t.currency}>
                {currency === "BDT" ? "৳ BDT" : "$ USD"}
              </button>
            </form>

            {user ? (
              <>
                {isAdminRole(user.role) ? (
                  <Link href="/admin" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "hidden sm:inline-flex")}>
                    <ShieldCheck aria-hidden /> {t.admin}
                  </Link>
                ) : null}
                <Link href="/account" className="text-sm font-semibold text-ink hover:underline" aria-label={t.account}>
                  <span className="hidden sm:inline">{t.account}</span>
                  <LayoutDashboard className="size-5 sm:hidden" aria-hidden />
                </Link>
              </>
            ) : (
              <Link href="/login" className="text-sm font-semibold text-ink hover:underline">
                {locale === "bn" ? "সাইন ইন" : "Sign in"}
              </Link>
            )}

            <Link href="/cart" className="relative grid size-10 place-items-center rounded-lg hover:bg-zinc-100" aria-label={`${t.cart} (${count})`}>
              <ShoppingCart className="size-5 text-ink" aria-hidden />
              {count > 0 ? (
                <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[#ffdd00] px-1 text-[11px] font-bold text-ink">{count}</span>
              ) : null}
            </Link>
          </div>
        </div>
        <div className="container-page pb-3 lg:hidden">
          <SearchBox placeholder={t.search} />
        </div>
      </header>
    </>
  );
}
