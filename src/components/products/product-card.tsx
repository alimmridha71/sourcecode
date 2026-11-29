import Link from "next/link";
import { Download, Eye, ShoppingCart } from "lucide-react";
import { addToCartAction } from "@/actions/cart";
import { Stars } from "@/components/ui/misc";
import { convertFromBdt, discountLabelBn, discountPercent, formatMoney, type Currency } from "@/lib/utils";
import type { ProductCardData } from "@/lib/data/catalog";

export function Price({ regular, sale, currency, usdRate, className }: { regular: number; sale: number | null; currency: Currency; usdRate: number; className?: string }) {
  const r = convertFromBdt(Number(regular), currency, usdRate);
  const s = sale != null ? convertFromBdt(Number(sale), currency, usdRate) : null;
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-2 ${className ?? ""}`}>
      <span className="font-bold">{formatMoney(s ?? r, currency)}</span>
      {s != null && s < r ? <del className="text-xs font-normal opacity-80">{formatMoney(r, currency)}</del> : null}
    </span>
  );
}

export function ProductCard({ p, currency, usdRate, labels }: { p: ProductCardData; currency: Currency; usdRate: number; labels?: { addToCart: string; details: string; preview: string } }) {
  const off = discountPercent(Number(p.regular_price), p.sale_price == null ? null : Number(p.sale_price));
  const l = labels ?? { addToCart: "Add to cart", details: "View details", preview: "Live preview" };
  return (
    <article className="group flex h-full flex-col rounded-[var(--radius-card)] border border-line bg-white p-2 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]">
      <div className="relative">
        <Link href={`/products/${p.slug}`} className="relative block overflow-hidden rounded-md bg-brand-50" aria-label={p.title}>
          {p.thumbnail_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.thumbnail_url} alt="" loading="lazy" decoding="async" className="aspect-[1.05] w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]" />
          ) : (
            <div className="aspect-[1.05] w-full" />
          )}
          <span className="absolute inset-0 grid place-items-center bg-gradient-to-b from-ink/10 to-ink/70 opacity-0 transition group-hover:opacity-100">
            <span className="gradient-border rounded-lg px-4 py-2 text-sm font-medium text-ink">{l.details}</span>
          </span>
        </Link>
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          {p.is_demo ? <span className="rounded bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">Demo</span> : null}
          {p.is_featured ? <span className="rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-700">Featured</span> : null}
          {p.membership_eligible ? <span className="rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent-500">Members</span> : null}
        </div>
        <div className="brand-gradient pointer-events-none absolute -right-2 bottom-5 py-1 pl-5 pr-3 text-white [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,12px_50%)]">
          <Price regular={Number(p.regular_price)} sale={p.sale_price == null ? null : Number(p.sale_price)} currency={currency} usdRate={usdRate} />
          {off > 0 ? <span className="ml-1.5 font-bangla text-xs font-semibold">{discountLabelBn(off)}</span> : null}
        </div>
      </div>
      <div className="flex flex-1 flex-col px-2.5 pb-3 pt-4">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted">
          {p.categories ? (
            <Link href={`/categories/${p.categories.slug}`} className="truncate hover:text-brand-700">
              {p.categories.name}
            </Link>
          ) : (
            <span />
          )}
          <span className="inline-flex shrink-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1" title="Views">
              <Eye className="size-3.5" aria-hidden /> {Number(p.view_count).toLocaleString("en-US")}
            </span>
            <span className="inline-flex items-center gap-1" title="Sales">
              <Download className="size-3.5" aria-hidden /> {p.sales_count}
            </span>
          </span>
        </div>
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug">
          <Link href={`/products/${p.slug}`} className="hover:text-brand-700">
            {p.title}
          </Link>
        </h3>
        {p.tech_stack.length ? (
          <ul className="mt-2 flex flex-wrap gap-1" aria-label="Technology">
            {p.tech_stack.slice(0, 3).map((t) => (
              <li key={t} className="rounded bg-surface px-1.5 py-0.5 text-[11px] text-ink-soft ring-1 ring-line">
                {t}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          <Stars rating={Number(p.rating_avg)} size={13} />
          <span>({p.review_count})</span>
        </div>
        <div className="mt-auto flex gap-2 pt-4">
          {p.demo_url ? (
            <a href={p.demo_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-xs font-semibold hover:bg-brand-50">
              <Eye className="size-3.5" aria-hidden /> {l.preview}
            </a>
          ) : (
            <Link href={`/products/${p.slug}`} className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-line text-xs font-semibold hover:bg-brand-50">
              {l.details}
            </Link>
          )}
          <form action={addToCartAction} className="flex-1">
            <input type="hidden" name="productId" value={p.id} />
            <button className="brand-gradient inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-white hover:brightness-95">
              <ShoppingCart className="size-3.5" aria-hidden /> {l.addToCart}
            </button>
          </form>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, currency, usdRate, cols = 4 }: { products: ProductCardData[]; currency: Currency; usdRate: number; cols?: 3 | 4 }) {
  return (
    <ul className={`grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 ${cols === 4 ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-3"}`}>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard p={p} currency={currency} usdRate={usdRate} />
        </li>
      ))}
    </ul>
  );
}
