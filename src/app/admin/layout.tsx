import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Coins, CreditCard, FileText, Video, FolderTree, Crown, LifeBuoy, LogOut, Mail, Package, PhoneCall, ScrollText, Settings, ShoppingBag, ShoppingCart, Sparkles, Star, TicketPercent, Users, ExternalLink } from "lucide-react";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";
import { logoutAction } from "@/actions/auth";
import { requireAdmin } from "@/lib/auth/session";
import { getSettings } from "@/lib/data/settings";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [admin, settings] = await Promise.all([requireAdmin(), getSettings()]);
  const items = [
    { href: "/admin", label: "Overview", icon: <BarChart3 />, exact: true },
    { href: "/admin/products", label: "Products", icon: <Package /> },
    { href: "/admin/creators", label: "Creators", icon: <Sparkles /> },
    { href: "/admin/payouts", label: "Creator payouts", icon: <Coins /> },
    { href: "/admin/categories", label: "Categories", icon: <FolderTree /> },
    { href: "/admin/orders", label: "Orders", icon: <ShoppingBag /> },
    { href: "/admin/incomplete-orders", label: "Incomplete orders", icon: <ShoppingCart /> },
    { href: "/admin/payments", label: "Payments", icon: <CreditCard /> },
    { href: "/admin/customers", label: "Customers", icon: <Users /> },
    { href: "/admin/memberships", label: "Memberships", icon: <Crown /> },
    { href: "/admin/coupons", label: "Coupons", icon: <TicketPercent /> },
    { href: "/admin/reviews", label: "Reviews", icon: <Star /> },
    { href: "/admin/support", label: "Support", icon: <LifeBuoy /> },
    { href: "/admin/callbacks", label: "Call Center", icon: <PhoneCall /> },
    { href: "/admin/content", label: "Content", icon: <FileText /> },
    { href: "/admin/videos", label: "Video reviews", icon: <Video /> },
    { href: "/admin/emails", label: "Emails & newsletter", icon: <Mail /> },
    { href: "/admin/audit-logs", label: "Audit logs", icon: <ScrollText /> },
    { href: "/admin/settings", label: "Settings", icon: <Settings /> },
  ];
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="flex h-14 items-center justify-between px-4 sm:px-6">
          <Link href="/admin" className="flex items-center gap-2 font-extrabold">
            <span className="brand-gradient grid size-7 place-items-center rounded-[7px_2px_7px_2px] text-sm text-white">{settings.brand.name.charAt(0)}</span>
            {settings.brand.name} <span className="rounded bg-brand-50 px-1.5 py-0.5 text-xs font-semibold text-brand-700">Admin</span>
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted sm:inline">
              {admin.email} · {admin.role.replace("_", " ")}
            </span>
            <Link href="/" className="inline-flex items-center gap-1 font-medium text-brand-700">
              Store <ExternalLink className="size-3.5" aria-hidden />
            </Link>
            <form action={logoutAction}>
              <button type="submit" className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-ink hover:bg-zinc-50">
                <LogOut className="size-3.5" aria-hidden /> Log out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[220px_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <SidebarNav items={items} />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
