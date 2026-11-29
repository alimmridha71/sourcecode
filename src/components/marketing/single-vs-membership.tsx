import Link from "next/link";
import { Check, X } from "lucide-react";
import { convertFromBdt, formatMoney, type Currency } from "@/lib/utils";

type Plan = { id: string; name: string; slug: string; interval: string; price: number; sale_price: number | null; all_eligible_products: boolean; store_discount_percent: number; membership_products: { product_id: string }[] };
type EligibleProduct = { id: string; effective_price: number | null };

/**
 * "Buy one by one vs membership" — totals are calculated live from the catalogue:
 * the sum of what the membership-eligible products would cost if bought individually.
 */
export function SingleVsMembership({ plans, eligible, currency, usdRate }: { plans: Plan[]; eligible: EligibleProduct[]; currency: Currency; usdRate: number }) {
  if (!plans.length || !eligible.length) return null;
  const money = (bdt: number) => formatMoney(convertFromBdt(bdt, currency, usdRate), currency);
  const best = [...plans].sort((a, b) => (b.interval === "lifetime" ? 1 : 0) - (a.interval === "lifetime" ? 1 : 0))[0];

  const rows = plans.map((p) => {
    const covered = p.all_eligible_products ? eligible : eligible.filter((e) => p.membership_products.some((m) => m.product_id === e.id));
    const separately = covered.reduce((s, e) => s + Number(e.effective_price ?? 0), 0);
    const price = Number(p.sale_price ?? p.price);
    return { p, count: covered.length, separately, price, save: Math.max(separately - price, 0) };
  });
  const hero = rows.find((r) => r.p.id === best.id) ?? rows[0];

  const features: [string, boolean, boolean][] = [
    ["Download the products you bought", true, true],
    [`Access to ${hero.count} membership-eligible products`, false, true],
    ["New eligible products added later", false, true],
    [`Discount on every other product (up to ${Math.max(...plans.map((p) => p.store_discount_percent))}%)`, false, true],
    ["Free updates during support period", true, true],
  ];

  return (
    <section className="mt-16" aria-labelledby="svm">
      <div className="mx-auto max-w-3xl text-center">
        <h2 id="svm" className="text-2xl font-bold tracking-tight sm:text-3xl">
          Single purchase <span className="text-muted">vs</span> <span className="brand-gradient-text">Membership</span>
        </h2>
        <p className="mt-2 text-muted">Prices are calculated live from our current catalogue.</p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="bg-surface text-left">
                <th className="p-3 font-semibold">What you get</th>
                <th className="p-3 text-center font-semibold">Single</th>
                <th className="p-3 text-center font-semibold text-brand-700">{best.name}</th>
              </tr>
            </thead>
            <tbody>
              {features.map(([label, single, member]) => (
                <tr key={label} className="border-t border-line">
                  <td className="p-3">{label}</td>
                  <td className="p-3 text-center">{single ? <Check className="mx-auto size-4 text-success" aria-label="Yes" /> : <X className="mx-auto size-4 text-danger" aria-label="No" />}</td>
                  <td className="p-3 text-center">{member ? <Check className="mx-auto size-4 text-success" aria-label="Yes" /> : <X className="mx-auto size-4 text-danger" aria-label="No" />}</td>
                </tr>
              ))}
              <tr className="border-t border-line bg-surface font-semibold">
                <td className="p-3">How you pay</td>
                <td className="p-3 text-center">Per product</td>
                <td className="p-3 text-center">{best.interval === "lifetime" ? "One payment, lifetime" : `Per ${best.interval === "monthly" ? "month" : "year"}`}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="brand-gradient rounded-xl p-6 text-white">
          <p className="text-sm font-semibold uppercase tracking-wide text-white/80">{hero.count} products bought one by one</p>
          <p className="mt-1 text-3xl font-extrabold line-through decoration-2 opacity-80">{money(hero.separately)}</p>
          <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-white/80">With {hero.p.name}</p>
          <p className="mt-1 text-5xl font-extrabold">{money(hero.price)}</p>
          {hero.save > 0 ? <p className="mt-3 inline-block rounded-full bg-white px-3 py-1 text-sm font-bold text-brand-700">You save {money(hero.save)}</p> : null}
          <Link href={`/checkout?plan=${hero.p.slug}`} className="mt-6 flex h-12 items-center justify-center rounded-lg bg-white font-semibold text-brand-700 hover:bg-brand-50">
            Get {hero.p.name}
          </Link>
          {rows.length > 1 ? (
            <ul className="mt-5 space-y-1 border-t border-white/25 pt-4 text-sm text-white/90">
              {rows
                .filter((r) => r.p.id !== hero.p.id)
                .map((r) => (
                  <li key={r.p.id} className="flex justify-between gap-2">
                    <span>{r.p.name}</span>
                    <span>
                      {money(r.price)}
                      {r.save > 0 ? ` · save ${money(r.save)}` : ""}
                    </span>
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
