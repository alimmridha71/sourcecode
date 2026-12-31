import Link from "next/link";
import { Download, Eye, ShoppingCart } from "lucide-react";
import { addToCartAction } from "@/actions/cart";
import { Stars } from "@/components/ui/misc";
import { convertFromBdt, discountLabelBn, discountPercent, formatMoney, type Currency } from "@/lib/utils";
import type { ProductCardData } from "@/lib/data/catalog";

export function Price({ regular, sale, currency, usdRate, locale = "en", className }: { regular: number; sale: number | null; currency: Currency; usdRate: number; locale?: "en" | "bn"; className?: string }) {
  const effective = sale ?? regular;
  if (effective <= 0) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-2 ${className ?? ""}`}>
        <span className="font-bold text-success">{locale === "bn" ? "ফ্রি" : "Free"}</span>
      </span>
    );
  }
  const r = convertFromBdt(Number(regular), currency, usdRate);
  const s = sale != null ? convertFromBdt(Number(sale), currency, usdRate) : null;
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-2 ${className ?? ""}`}>
      <span className="font-bold">{formatMoney(s ?? r, currency)}</span>
      {s != null && s < r ? <del className="text-xs font-normal opacity-80">{formatMoney(r, currency)}</del> : null}
    </span>
  );
}

export function ProductCard({ p, currency, usdRate, locale = "en", labels }: { p: ProductCardData; currency: Currency; usdRate: number; locale?: "en" | "bn"; labels?: { addToCart: string; details: string; preview: string } }) {
  const off = discountPercent(Number(p.regular_price), p.sale_price == null ? null : Number(p.sale_price));
  const l = labels ?? { addToCart: "Add to cart", details: "View details", preview: "Live preview" };
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]">
      <div className="relative p-2 pb-0">
        <Link href={`/products/${p.slug}`} className="relative block overflow-hidden rounded-xl border border-line/60 bg-zinc-100" aria-label={p.title}>
          {p.thumbnail_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.thumbnail_url}
              alt={p.title}
              loading="lazy"
              decoding="async"
              className="aspect-video w-full object-cover object-center transition duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="aspect-video w-full bg-zinc-100" />
          )}
          <span className="absolute inset-0 grid place-items-center bg-ink/40 opacity-0 backdrop-blur-[1px] transition group-hover:opacity-100">
            <span className="rounded-full bg-[#ffdd00] px-4 py-2 text-xs font-bold text-ink shadow-sm">{l.details}</span>
          </span>
        </Link>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted">
          <div className="flex min-w-0 items-center gap-1.5">
            {p.categories ? (
              <Link href={`/categories/${p.categories.slug}`} className="truncate font-medium hover:text-ink">
                {p.categories.name}
              </Link>
            ) : null}
            {p.is_featured ? <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">Featured</span> : null}
            {p.is_demo ? <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Demo</span> : null}
          </div>
          <span className="inline-flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1" title="Views">
              <Eye className="size-3.5" aria-hidden /> {Number(p.view_count).toLocaleString("en-US")}
            </span>
            <span className="inline-flex items-center gap-1" title="Sales">
              <Download className="size-3.5" aria-hidden /> {p.sales_count}
            </span>
          </span>
        </div>
        <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-ink">
          <Link href={`/products/${p.slug}`} className="hover:underline">
            {p.title}
          </Link>
        </h3>
        {p.tech_stack.length ? (
          <ul className="mt-2 flex flex-wrap gap-1" aria-label="Technology">
            {p.tech_stack.slice(0, 3).map((t) => (
              <li key={t} className="rounded-md bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">
                {t}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
          <div className="flex items-center gap-1.5">
            <Price regular={Number(p.regular_price)} sale={p.sale_price == null ? null : Number(p.sale_price)} currency={currency} usdRate={usdRate} locale={locale} className="text-base text-ink" />
            {off > 0 ? (
              <span className={locale === "bn" ? "rounded-full bg-[#ffdd00] px-2 py-0.5 font-bangla text-[11px] font-bold text-ink" : "rounded-full bg-[#ffdd00] px-2 py-0.5 text-[11px] font-bold text-ink"}>
                {locale === "bn" ? discountLabelBn(off) : `${off}% OFF`}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted">
            <Stars rating={Number(p.rating_avg)} size={13} />
            <span>({p.review_count})</span>
          </div>
        </div>
        <div className="mt-auto flex gap-2 pt-3">
          {p.demo_url ? (
            <a href={p.demo_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-xs font-semibold text-ink hover:bg-zinc-50">
              <Eye className="size-3.5" aria-hidden /> {l.preview}
            </a>
          ) : (
            <Link href={`/products/${p.slug}`} className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-line text-xs font-semibold text-ink hover:bg-zinc-50">
              {l.details}
            </Link>
          )}
          <form action={addToCartAction} className="flex-1">
            <input type="hidden" name="productId" value={p.id} />
            <button className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#ffdd00] text-xs font-bold text-ink transition hover:bg-[#f5d000]">
              <ShoppingCart className="size-3.5" aria-hidden /> {l.addToCart}
            </button>
          </form>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products, currency, usdRate, locale = "en", cols = 4 }: { products: ProductCardData[]; currency: Currency; usdRate: number; locale?: "en" | "bn"; cols?: 3 | 4 }) {
  return (
    <ul className={`grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 ${cols === 4 ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-3"}`}>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard p={p} currency={currency} usdRate={usdRate} locale={locale} />
        </li>
      ))}
    </ul>
  );
}
