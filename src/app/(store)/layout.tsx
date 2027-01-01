import { Header } from "@/components/layout/header";
import { Footer, WhatsAppButton } from "@/components/layout/footer";
import { SetupNotice } from "@/components/layout/setup-notice";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { OfferBar } from "@/components/marketing/offer-bar";
import { PromoPopup } from "@/components/marketing/promo-popup";
import { ChatAssistant } from "@/components/marketing/chat-assistant";
import { CallCenterWidget } from "@/components/marketing/call-center-widget";
import { getSettings } from "@/lib/data/settings";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";
import { cartCount } from "@/lib/commerce/cart";
import { getDictionary, getLocale } from "@/lib/i18n";

/** Only same-site paths or http(s) URLs are allowed for admin-configured promo links. */
function safeLink(href: string) {
  return href.startsWith("/") && !href.startsWith("//") ? href : /^https?:\/\//i.test(href) ? href : "";
}

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, user, count, t, locale] = await Promise.all([getSettings(), getSessionUser(), cartCount().catch(() => 0), getDictionary(), getLocale()]);
  if (settings.maintenance.enabled && !(user && isAdminRole(user.role))) {
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="brand-gradient-text text-3xl font-extrabold">{settings.brand.name}</p>
          <h1 className="mt-4 text-xl font-semibold">We&apos;ll be right back</h1>
          <p className="mt-2 max-w-md text-muted">{settings.maintenance.message}</p>
        </div>
      </main>
    );
  }
  const offer = settings.offer_bar;
  const popup = settings.promo_popup;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <SetupNotice />
      {offer?.enabled ? <OfferBar cfg={{ ...offer, link: safeLink(offer.link) }} /> : null}
      <Header hideAnnouncement={Boolean(offer?.enabled)} />
      <main id="main" className="pb-16 md:pb-0">
        {children}
      </main>
      <Footer />
      <WhatsAppButton />
      {settings.call_center?.enabled !== false && (settings.call_center?.phone || settings.contact.phone) ? (
        <CallCenterWidget
          phone={settings.call_center?.phone || settings.contact.phone}
          whatsapp={settings.call_center?.whatsapp || settings.contact.whatsapp}
          hours={settings.call_center?.hours || "10:00 AM – 10:00 PM (Daily)"}
          locale={locale}
        />
      ) : null}
      <MobileBottomNav
        cartCount={count}
        accountHref={user ? "/account" : "/login"}
        labels={{ home: t.home, categories: t.categories, membership: t.membership, cart: t.cart, account: user ? t.account : t.login }}
      />
      {popup?.enabled ? <PromoPopup cfg={{ ...popup, link: safeLink(popup.link) }} /> : null}
      {settings.assistant?.enabled !== false ? <ChatAssistant name={settings.assistant?.name || "Assistant"} greeting={settings.assistant?.greeting || "Hi! How can I help?"} /> : null}
    </>
  );
}
