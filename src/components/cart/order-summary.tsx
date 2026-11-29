import { removeCouponAction } from "@/actions/cart";
import { couponErrorMessages } from "@/lib/coupons";
import { formatMoney } from "@/lib/utils";
import type { PricingResult } from "@/lib/pricing";

export function OrderSummary({ pricing, couponCode, taxLabel, membershipPercent }: { pricing: PricingResult; couponCode: string | null; taxLabel: string; membershipPercent: number }) {
  const c = pricing.currency;
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between">
        <dt className="text-muted">Subtotal</dt>
        <dd>{formatMoney(pricing.subtotal, c)}</dd>
      </div>
      {pricing.membershipDiscount > 0 ? (
        <div className="flex justify-between text-success">
          <dt>Membership discount ({membershipPercent}%)</dt>
          <dd>−{formatMoney(pricing.membershipDiscount, c)}</dd>
        </div>
      ) : null}
      {couponCode ? (
        <div className="flex items-start justify-between gap-2">
          <dt className={pricing.couponApplied ? "text-success" : "text-muted"}>
            Coupon <span className="font-mono font-semibold">{couponCode}</span>
            <form action={removeCouponAction} className="inline">
              <button className="ml-2 text-xs text-danger underline">remove</button>
            </form>
            {pricing.couponError ? <span className="block text-xs text-danger">{couponErrorMessages[pricing.couponError]}</span> : null}
          </dt>
          <dd className="text-success">{pricing.couponApplied ? `−${formatMoney(pricing.couponDiscount, c)}` : "—"}</dd>
        </div>
      ) : null}
      {pricing.tax > 0 ? (
        <div className="flex justify-between">
          <dt className="text-muted">{taxLabel}</dt>
          <dd>{formatMoney(pricing.tax, c)}</dd>
        </div>
      ) : null}
      <div className="flex justify-between border-t border-line pt-3 text-base font-bold">
        <dt>Total</dt>
        <dd>{formatMoney(pricing.total, c)}</dd>
      </div>
    </dl>
  );
}
