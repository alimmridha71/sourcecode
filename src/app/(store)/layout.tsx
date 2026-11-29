import { Header } from "@/components/layout/header";
import { Footer, WhatsAppButton } from "@/components/layout/footer";
import { SetupNotice } from "@/components/layout/setup-notice";
import { getSettings } from "@/lib/data/settings";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, user] = await Promise.all([getSettings(), getSessionUser()]);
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
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <SetupNotice />
      <Header />
      <main id="main">{children}</main>
      <Footer />
      <WhatsAppButton />
    </>
  );
}
