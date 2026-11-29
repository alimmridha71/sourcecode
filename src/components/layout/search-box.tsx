"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

type Suggestion = { slug: string; title: string; thumbnail_url: string | null; effective_price: number | null };

export function SearchBox({ placeholder, className }: { placeholder: string; className?: string }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const router = useRouter();
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const visible = q.trim().length >= 2 ? items : [];

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (res.ok) {
          const json = (await res.json()) as { items: Suggestion[] };
          setItems(json.items);
          setOpen(true);
          setActive(-1);
        }
      } catch {
        /* aborted */
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={boxRef} className={`relative ${className ?? ""}`}>
      <form
        role="search"
        action="/products"
        onSubmit={(e) => {
          if (active >= 0 && visible[active]) {
            e.preventDefault();
            router.push(`/products/${visible[active].slug}`);
            setOpen(false);
          }
        }}
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search products
        </label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={`${listId}-input`}
          name="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => visible.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, visible.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && visible.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className="h-11 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      </form>
      {open && visible.length > 0 ? (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-line bg-white shadow-[var(--shadow-card-hover)]">
          {visible.map((it, i) => (
            <li key={it.slug} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={`/products/${it.slug}`}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 text-sm hover:bg-brand-50 ${i === active ? "bg-brand-50" : ""}`}
              >
                {it.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.thumbnail_url} alt="" className="size-9 rounded object-cover" />
                ) : null}
                <span className="line-clamp-1 flex-1">{it.title}</span>
                {it.effective_price != null ? <span className="text-xs font-semibold text-brand-700">৳{Number(it.effective_price).toLocaleString()}</span> : null}
              </Link>
            </li>
          ))}
          <li>
            <Link href={`/products?q=${encodeURIComponent(q)}`} onClick={() => setOpen(false)} className="block border-t border-line px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">
              See all results for “{q}”
            </Link>
          </li>
        </ul>
      ) : null}
    </div>
  );
}
