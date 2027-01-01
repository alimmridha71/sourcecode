import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali, PT_Serif } from "next/font/google";
import { Toaster } from "sonner";
import { TrackingScripts } from "@/components/analytics/tracking-scripts";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import "./globals.css";
import { getSettings } from "@/lib/data/settings";
import { getLocale } from "@/lib/i18n";
import { allowIndexing, appUrl } from "@/lib/env";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bangla = Noto_Sans_Bengali({ subsets: ["bengali"], weight: ["400", "500", "600", "700"], variable: "--font-noto-bengali", display: "swap" });
const ptSerif = PT_Serif({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-pt-serif", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    metadataBase: new URL(appUrl()),
    title: { default: s.seo.title, template: `%s | ${s.brand.name}` },
    description: s.seo.description,
    applicationName: s.brand.name,
    // Canonical URLs are set per page (a site-wide canonical would mark every page a duplicate of the homepage).
    ...(allowIndexing() ? {} : { robots: { index: false, follow: false } }),
    openGraph: { type: "website", siteName: s.brand.name, title: s.seo.title, description: s.seo.description, images: [s.seo.og_image && s.seo.og_image !== "/og-image.png" ? s.seo.og_image : "/og-image.png?v=2"] },
    twitter: { card: "summary_large_image", title: s.seo.title, description: s.seo.description, images: [s.seo.og_image && s.seo.og_image !== "/og-image.png" ? s.seo.og_image : "/og-image.png?v=2"] },
    icons: {
      icon: [
        { url: "/favicon.ico?v=4", sizes: "48x48", type: "image/x-icon" },
        { url: "/icon.png?v=4", sizes: "192x192", type: "image/png" },
        { url: "/icon.svg?v=2", type: "image/svg+xml" },
      ],
      shortcut: "/favicon.ico?v=4",
      apple: "/apple-touch-icon.png?v=4",
    },
  };
}

export const viewport: Viewport = { themeColor: "#ffdd00", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${bangla.variable} ${ptSerif.variable}`}>
      <body className="min-h-dvh">
        <NavigationProgress />
        <TrackingScripts />
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
