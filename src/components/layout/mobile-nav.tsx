"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

export function MobileNav({
  categories,
  labels,
  accountHref,
}: {
  categories: { name: string; slug: string }[];
  labels: { products: string; membership: string; categories: string; account: string };
  accountHref: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-lg hover:bg-brand-50" aria-label="Open menu" aria-expanded={open}>
        <Menu className="size-5" aria-hidden />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <nav onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)} className="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-lg font-bold">Menu</span>
              <button type="button" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-lg hover:bg-brand-50" aria-label="Close menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <Link href="/products" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-brand-50">
              {labels.products}
            </Link>
            <Link href="/membership" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-brand-50">
              {labels.membership}
            </Link>
            <Link href={accountHref} className="rounded-lg px-3 py-2.5 font-semibold hover:bg-brand-50">
              {labels.account}
            </Link>
            <p className="mt-5 px-3 text-xs font-semibold uppercase tracking-wide text-muted">{labels.categories}</p>
            {categories.map((c) => (
              <Link key={c.slug} href={`/categories/${c.slug}`} className="rounded-lg px-3 py-2 text-sm hover:bg-brand-50">
                {c.name}
              </Link>
            ))}
          </nav>
        </div>
      ) : null}
    </div>
  );
}
