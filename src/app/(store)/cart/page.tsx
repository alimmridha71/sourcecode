import type { Metadata } from "next";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { getCartEntries, getCouponCode } from "@/lib/commerce/cart";
import { priceCart } from "@/lib/commerce/pricing-context";
import { getSessionUser } from "@/lib/auth/session";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency } from "@/lib/i18n";
import { removeFromCartAction, updateCartItemAction } from "@/actions/cart";
import { CouponForm } from "@/components/cart/coupon-form";
import { OrderSummary } from "@/components/cart/order-summary";
import { Alert, Card, EmptyState } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default async function CartPage() {
  const [entries, user, couponCode, currency, settings] = await Promise.all([getCartEntries(), getSessionUser(), getCouponCode(), getDisplayCurrency(), getSettings()]);
  const priced = await priceCart(entries, { userId: user?.id ?? null, currency, couponCode });
  const lines = priced.pricing.lines;

  return (
    <div className="container-page py-10">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Your cart</h1>
      {!lines.length ? (
        <EmptyState title="Your cart is empty" description="Browse the catalogue and add products to your cart." action={<Link href="/products" className={buttonVariants()}>Browse products</Link>} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <div>
            {entries.length > lines.length ? <Alert tone="warning" className="mb-4">Some items were removed because they are no longer available.</Alert> : null}
            {priced.ownedProductIds.length ? <Alert tone="warning" className="mb-4">You already own some items in your cart. Remove them to continue — they are in My Downloads.</Alert> : null}
            <ul className="divide-y divide-line rounded-xl border border-line bg-white">
              {lines.map((l) => {
                const p = priced.products.find((x) => x.id === l.productId)!;
                const owned = priced.ownedProductIds.includes(p.id);
                return (
                  <li key={p.id} className="flex flex-col gap-4 p-4 md:flex-row md:items-center lg:flex-col lg:items-stretch xl:flex-row xl:items-center">
                    <Link href={`/products/${p.slug}`} className="shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.thumbnail_url ? <img src={p.thumbnail_url} alt="" className="h-20 w-28 rounded-lg object-cover object-top" /> : <div className="h-20 w-28 rounded-lg bg-brand-50" />}
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link href={`/products/${p.slug}`} className="line-clamp-2 font-semibold hover:text-brand-700">
                        {p.title}
                      </Link>
                      <p className="mt-1 text-sm text-muted">{formatMoney(l.unitPrice, currency)} per license</p>
                      {owned ? <p className="mt-1 text-xs font-semibold text-warning">Already owned</p> : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <form action={updateCartItemAction} className="flex items-center gap-1">
                        <input type="hidden" name="productId" value={p.id} />
                        <label htmlFor={`q-${p.id}`} className="sr-only">
                          Licenses
                        </label>
                        <select id={`q-${p.id}`} name="quantity" defaultValue={l.quantity} className="h-9 rounded-lg border border-line px-2 text-sm">
                          {[1, 2, 3, 4, 5, 10].map((n) => (
                            <option key={n} value={n}>
                              {n} license{n > 1 ? "s" : ""}
                            </option>
                          ))}
                        </select>
                        <button className="h-9 rounded-lg border border-line px-2 text-xs font-medium hover:bg-brand-50">Update</button>
                      </form>
                      <p className="w-24 text-right font-semibold">{formatMoney(l.lineSubtotal, currency)}</p>
                      <form action={removeFromCartAction}>
                        <input type="hidden" name="productId" value={p.id} />
                        <button className="grid size-9 place-items-center rounded-lg text-danger hover:bg-red-50" aria-label={`Remove ${p.title}`}>
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-muted">Digital products — no shipping. Additional licenses add extra domain activations.</p>
          </div>
          <aside>
            <Card className="space-y-5 p-5">
              <CouponForm />
              <OrderSummary pricing={priced.pricing} couponCode={couponCode} taxLabel={settings.tax.label} membershipPercent={priced.membershipDiscountPercent} />
              {priced.ownedProductIds.length ? (
                <span className={buttonVariants({ size: "lg", className: "w-full opacity-50" })} aria-disabled>
                  Remove owned items to continue
                </span>
              ) : (
                <Link href="/checkout" className={buttonVariants({ size: "lg", className: "w-full" })}>
                  Proceed to checkout
                </Link>
              )}
              {!user ? (
                <p className="text-center text-xs text-muted">
                  <Link href="/login?next=/cart" className="font-semibold text-brand-700">Log in</Link> to save your cart and use member discounts.
                </p>
              ) : null}
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
