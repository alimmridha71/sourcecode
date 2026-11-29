"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Crown, House, LayoutGrid, ShoppingCart, UserRound } from "lucide-react";

/** App-style bottom navigation on phones (hidden from md up). */
export function MobileBottomNav({ cartCount, accountHref, labels }: { cartCount: number; accountHref: string; labels: { home: string; categories: string; membership: string; cart: string; account: string } }) {
  const path = usePathname();
  const items = [
    { href: "/", label: labels.home, Icon: House, active: path === "/" },
    { href: "/categories", label: labels.categories, Icon: LayoutGrid, active: path.startsWith("/categories") || path.startsWith("/products") },
    { href: "/membership", label: labels.membership, Icon: Crown, active: path.startsWith("/membership") },
    { href: "/cart", label: labels.cart, Icon: ShoppingCart, active: path.startsWith("/cart") || path.startsWith("/checkout"), badge: cartCount },
    { href: accountHref, label: labels.account, Icon: UserRound, active: path.startsWith("/account") || path.startsWith("/login") },
  ];
  return (
    <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid grid-cols-5">
        {items.map(({ href, label, Icon, active, badge }) => (
          <li key={label}>
            <Link href={href} aria-current={active ? "page" : undefined} className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-brand-700" : "text-muted"}`}>
              <Icon className="size-5" aria-hidden />
              {label}
              {badge ? <span className="absolute right-[calc(50%-18px)] top-1 grid min-w-4 place-items-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-white">{badge}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
