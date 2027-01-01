import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { getSettings } from "@/lib/data/settings";
import { getCategories } from "@/lib/data/catalog";
import { getDictionary } from "@/lib/i18n";

export async function Footer() {
  const [s, categories, t] = await Promise.all([getSettings(), getCategories(), getDictionary()]);
  const socials = Object.entries(s.social).filter(([, v]) => v) as [string, string][];
  return (
    <footer className="mt-20 border-t border-line bg-white">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Logo name={s.brand.name} tagline={s.brand.tagline} logoUrl={s.brand.logo_url} />
          <p className="mt-4 max-w-sm text-sm leading-6 text-muted">{s.footer.about}</p>
          <ul className="mt-5 space-y-2 text-sm text-ink-soft">
            {s.contact.email ? (
              <li className="flex items-center gap-2">
                <Mail className="size-4 text-brand-600" aria-hidden /> <a href={`mailto:${s.contact.email}`}>{s.contact.email}</a>
              </li>
            ) : null}
            {s.contact.phone ? (
              <li className="flex items-center gap-2">
                <Phone className="size-4 text-brand-600" aria-hidden /> {s.contact.phone}
              </li>
            ) : null}
            {s.contact.address ? (
              <li className="flex items-center gap-2">
                <MapPin className="size-4 text-brand-600" aria-hidden /> {s.contact.address}
              </li>
            ) : null}
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold">{t.categories}</h2>
          <ul className="mt-4 space-y-2 text-sm text-muted">
            {categories
              .filter((c) => !c.parent_id)
              .slice(0, 6)
              .map((c) => (
                <li key={c.id}>
                  <Link href={`/categories/${c.slug}`} className="hover:text-brand-700">
                    {c.name}
                  </Link>
                </li>
              ))}
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold">{t.company}</h2>
          <ul className="mt-4 space-y-2 text-sm text-muted">
            <li><Link href="/pages/about" className="hover:text-brand-700">{t.about}</Link></li>
            <li><Link href="/pages/contact" className="hover:text-brand-700">{t.contact}</Link></li>
            <li><Link href="/membership" className="hover:text-brand-700">{t.membership}</Link></li>
            <li><Link href="/reviews" className="hover:text-brand-700">{t.reviewsTutorials}</Link></li>
            <li><Link href="/account/support" className="hover:text-brand-700">{t.support}</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold">{t.legal}</h2>
          <ul className="mt-4 space-y-2 text-sm text-muted">
            <li><Link href="/pages/terms" className="hover:text-brand-700">{t.terms}</Link></li>
            <li><Link href="/pages/privacy" className="hover:text-brand-700">{t.privacy}</Link></li>
            <li><Link href="/pages/refund-policy" className="hover:text-brand-700">{t.refundPolicy}</Link></li>
            <li><Link href="/pages/download-policy" className="hover:text-brand-700">{t.downloadPolicy}</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="container-page flex flex-col items-center justify-between gap-3 py-5 text-xs text-muted sm:flex-row">
          <p>
            © {new Date().getFullYear()} {s.brand.name}. {s.footer.copyright}
          </p>
          {socials.length ? (
            <ul className="flex gap-4">
              {socials.map(([k, v]) => (
                <li key={k}>
                  <a href={v} target="_blank" rel="noopener noreferrer" className="capitalize hover:text-brand-700">
                    {k}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </footer>
  );
}

export async function WhatsAppButton() {
  const s = await getSettings();
  const number = (s.call_center?.whatsapp || s.contact.whatsapp)?.replace(/[^0-9]/g, "");
  if (!number || number.length < 8) return null;
  return (
    <a
      href={`https://wa.me/${number}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Message on WhatsApp"
      className="fixed bottom-[13.5rem] right-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-bold text-white shadow-lg transition hover:scale-105 md:bottom-[9.5rem] md:right-5"
    >
      <svg viewBox="0 0 24 24" className="size-5 shrink-0 fill-current" aria-hidden>
        <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.92 9.92 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.07.9.92-3-.2-.31a8.2 8.2 0 1 1 6.83 3.74Zm4.5-6.13c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.78.96-.14.17-.29.19-.54.06-.25-.12-1.04-.38-1.98-1.22a7.43 7.43 0 0 1-1.37-1.7c-.14-.25-.02-.38.11-.5.11-.12.25-.29.37-.43.12-.15.16-.25.25-.42.08-.16.04-.31-.02-.43-.06-.13-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.66.31 2.77 2.77 0 0 0-.86 2.06 4.8 4.8 0 0 0 1 2.56c.13.16 1.75 2.67 4.24 3.75.6.26 1.06.41 1.42.52.6.19 1.14.16 1.57.1.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.29Z" />
      </svg>
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  );
}
