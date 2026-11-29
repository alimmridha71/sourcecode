import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCartEntries, getCouponCode } from "@/lib/commerce/cart";
import { priceCart, loadCoupon } from "@/lib/commerce/pricing-context";
import { calculateTotals, type PricingResult } from "@/lib/pricing";
import { getSessionUser } from "@/lib/auth/session";
import { getSettings } from "@/lib/data/settings";
import { availableProviders } from "@/lib/payments/registry";
import { manualMethods } from "@/lib/payments/manual";
import { createAdminClient } from "@/lib/supabase/admin";
import { CallbackRequestForm, CheckoutForm } from "@/components/checkout/checkout-form";
import { CouponForm } from "@/components/cart/coupon-form";
import { OrderSummary } from "@/components/cart/order-summary";
import { Alert, Card } from "@/components/ui/misc";
import { formatMoney, type Currency } from "@/lib/utils";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan: planSlug } = await searchParams;
  const [user, settings, couponCode] = await Promise.all([getSessionUser(), getSettings(), getCouponCode()]);
  const methods = availableProviders(settings.payments);

  if (planSlug && !user) redirect(`/login?next=${encodeURIComponent(`/checkout?plan=${planSlug}`)}`);
  if (!planSlug && !user && !settings.checkout.guest_checkout_enabled) redirect("/login?next=/checkout");

  const priceFor = async (currency: Currency): Promise<{ pricing: PricingResult; items: { title: string; total: number }[]; owned: number; membershipPct: number } | null> => {
    if (planSlug) {
      const { data: plan } = await createAdminClient().from("membership_plans").select("*").eq("slug", planSlug).eq("is_active", true).maybeSingle();
      if (!plan) return null;
      const coupon = await loadCoupon(couponCode, user?.id ?? null);
      const pricing = calculateTotals({
        lines: [{ kind: "membership", membershipPlanId: plan.id, title: plan.name, unitPrice: Number(plan.sale_price ?? plan.price), quantity: 1 }],
        currency,
        usdRate: settings.currency.usd_rate,
        membershipDiscountPercent: 0,
        tax: { enabled: settings.tax.enabled, ratePercent: settings.tax.rate_percent, inclusive: settings.tax.inclusive },
        coupon: coupon?.rule.scope === "membership" ? coupon : null,
      });
      if (couponCode && coupon && coupon.rule.scope !== "membership") pricing.couponError = "not_applicable";
      return { pricing, items: pricing.lines.map((l) => ({ title: l.title, total: l.lineSubtotal })), owned: 0, membershipPct: 0 };
    }
    const entries = await getCartEntries();
    const priced = await priceCart(entries, { userId: user?.id ?? null, currency, couponCode });
    if (!priced.pricing.lines.length) return null;
    return {
      pricing: priced.pricing,
      items: priced.pricing.lines.map((l) => ({ title: `${l.title}${l.quantity > 1 ? ` × ${l.quantity}` : ""}`, total: l.lineSubtotal })),
      owned: priced.ownedProductIds.length,
      membershipPct: priced.membershipDiscountPercent,
    };
  };

  const bdt = await priceFor("BDT");
  if (!bdt) redirect(planSlug ? "/membership" : "/cart");
  if (bdt.owned) redirect("/cart");
  const needsUsd = methods.some((m) => !m.currencies.includes("BDT"));
  const usd = needsUsd ? await priceFor("USD") : null;

  const billing = (user?.profile.billing_address ?? {}) as Record<string, string | null>;
  const formMethods = [
    ...methods.map((m) => {
      const currency: Currency = m.currencies.includes("BDT") ? "BDT" : "USD";
      const total = currency === "BDT" ? bdt.pricing.total : usd?.pricing.total ?? 0;
      return { id: m.id as string, label: m.label, description: m.description, currency, totalLabel: formatMoney(total, currency) };
    }),
    // Manual wallet payments (Send Money + TrxID), verified by an admin.
    ...manualMethods(settings.manual_payment).map((m) => ({
      id: m.id as string,
      label: m.label,
      description: m.description,
      currency: "BDT" as Currency,
      totalLabel: formatMoney(bdt.pricing.total, "BDT"),
      manual: { wallet: m.wallet, number: m.number, accountType: m.accountType, instructions: settings.manual_payment.instructions, verifyHours: settings.manual_payment.verify_hours },
    })),
  ];

  return (
    <div className="container-page py-10">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">Checkout</h1>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div>
          {!user ? (
            <Alert className="mb-5">
              Checking out as a guest. <Link href="/login?next=/checkout" className="font-semibold underline">Log in</Link> or{" "}
              <Link href="/register" className="font-semibold underline">create an account</Link> to manage downloads — guest purchases are linked when you verify the same email.
            </Alert>
          ) : null}
          {formMethods.length ? (
            <CheckoutForm
              methods={formMethods}
              idempotencyKey={crypto.randomUUID()}
              plan={planSlug}
              emailLocked={Boolean(user)}
              captureNotice={settings.recovery?.enabled ? settings.recovery.capture_notice || "" : null}
              defaults={{
                name: user?.profile.full_name ?? "",
                email: user?.email ?? "",
                phone: user?.profile.phone ?? "",
                company: billing.company ?? "",
                address: billing.address ?? "",
                city: billing.city ?? "",
                country: billing.country ?? "",
              }}
            />
          ) : settings.recovery?.enabled ? (
            <CallbackRequestForm
              plan={planSlug}
              notice={settings.recovery.capture_notice}
              whatsapp={settings.contact.whatsapp}
              defaults={{ name: user?.profile.full_name ?? "", email: user?.email ?? "", phone: user?.profile.phone ?? "" }}
            />
          ) : (
            <Alert tone="warning" title="Online payments are not available yet">
              No payment gateway is configured for this store. The store owner needs to add SSLCommerz, bKash or Stripe credentials (see docs/PAYMENT_SETUP.md). Please contact support to complete your purchase.
            </Alert>
          )}
        </div>
        <aside>
          <Card className="space-y-5 p-5">
            <h2 className="font-semibold">Order summary</h2>
            <ul className="space-y-2 text-sm">
              {bdt.items.map((i) => (
                <li key={i.title} className="flex justify-between gap-3">
                  <span className="line-clamp-2">{i.title}</span>
                  <span className="shrink-0">{formatMoney(i.total, "BDT")}</span>
                </li>
              ))}
            </ul>
            <CouponForm />
            <OrderSummary pricing={bdt.pricing} couponCode={couponCode} taxLabel={settings.tax.label} membershipPercent={bdt.membershipPct} />
            {usd ? <p className="text-xs text-muted">Card payments via Stripe are charged in USD: {formatMoney(usd.pricing.total, "USD")} (rate ৳{settings.currency.usd_rate} = $1).</p> : null}
          </Card>
        </aside>
      </div>
    </div>
  );
}
