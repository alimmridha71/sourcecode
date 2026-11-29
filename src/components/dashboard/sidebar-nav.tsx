"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; icon: ReactNode; exact?: boolean };

export function SidebarNav({ items, footer }: { items: NavItem[]; footer?: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Dashboard" className="rounded-xl border border-line bg-white p-2">
      <ul className="flex gap-1 overflow-x-auto lg:flex-col">
        {items.map((it) => {
          const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(`${it.href}/`);
          return (
            <li key={it.href} className="shrink-0">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium [&_svg]:size-4",
                  active ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:bg-surface",
                )}
              >
                {it.icon}
                {it.label}
              </Link>
            </li>
          );
        })}
        {footer ? <li className="shrink-0 lg:mt-2 lg:border-t lg:border-line lg:pt-2">{footer}</li> : null}
      </ul>
    </nav>
  );
}
