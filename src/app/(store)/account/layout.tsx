import type { Metadata } from "next";
import { Crown, Download, Heart, History, KeyRound, LayoutDashboard, LifeBuoy, LogOut, Package, PlusCircle, Shield, ShieldCheck, Sparkles, Star, Upload, UserRound, Wallet } from "lucide-react";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";
import { isAdminRole, requireUser } from "@/lib/auth/session";
import { logoutAction } from "@/actions/auth";

export const metadata: Metadata = { title: "My account", robots: { index: false, follow: false } };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/account");
  const items = [
    ...(isAdminRole(user.role) ? [{ href: "/admin", label: "Admin Panel", icon: <ShieldCheck /> }] : []),
    { href: "/account", label: "Overview", icon: <LayoutDashboard />, exact: true },
    { href: "/account/creator", label: "Creator Studio", icon: <Sparkles />, exact: true },
    { href: "/account/creator/products", label: "My Digital Products", icon: <Upload /> },
    { href: "/account/creator/products/new", label: "Upload Product", icon: <PlusCircle /> },
    { href: "/account/creator/payouts", label: "Earnings & Payouts", icon: <Wallet /> },
    { href: "/account/orders", label: "My Orders", icon: <Package /> },
    { href: "/account/downloads", label: "My Downloads", icon: <Download /> },
    { href: "/account/membership", label: "My Membership", icon: <Crown /> },
    { href: "/account/licenses", label: "My Licenses", icon: <KeyRound /> },
    { href: "/account/download-history", label: "Download History", icon: <History /> },
    { href: "/account/wishlist", label: "Wishlist", icon: <Heart /> },
    { href: "/account/reviews", label: "Reviews", icon: <Star /> },
    { href: "/account/profile", label: "Profile Settings", icon: <UserRound /> },
    { href: "/account/security", label: "Security Settings", icon: <Shield /> },
    { href: "/account/support", label: "Support Tickets", icon: <LifeBuoy /> },
  ];
  return (
    <div className="container-page py-8">
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-3 hidden px-1 lg:block">
            <p className="text-sm font-semibold">{user.profile.full_name || "My account"}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <SidebarNav
            items={items}
            footer={
              <form action={logoutAction}>
                <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-danger hover:bg-red-50">
                  <LogOut className="size-4" aria-hidden /> Logout
                </button>
              </form>
            }
          />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
