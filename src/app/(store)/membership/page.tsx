import type { Metadata } from "next";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { PlanBenefits, FaqList } from "@/components/home/sections";
import { Badge, Card, EmptyState } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { getPlans } from "@/lib/data/catalog";
import { SingleVsMembership } from "@/components/marketing/single-vs-membership";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import { getSettings } from "@/lib/data/settings";
import { getDisplayCurrency } from "@/lib/i18n";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn, convertFromBdt, formatDate, formatMoney } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Membership plans",
  description: "Monthly, yearly and lifetime memberships with access to membership-eligible products and store-wide discounts.",
  alternates: { canonical: "/membership" },
};

export default async function MembershipPage() {
  const [plans, settings, currency, user] = await Promise.all([getPlans(), getSettings(), getDisplayCurrency(), getSessionUser()]);
  const { data: eligible } = isSupabaseConfigured()
    ? await createPublicClient().from("products").select("id, effective_price").eq("status", "published").eq("membership_eligible", true).limit(2000)
    : { data: [] as { id: string; effective_price: number | null }[] };
  let current: { plan_id: string; expires_at: string | null } | null = null;
  if (user) {
    const supabase = await createClient();
    const { data } = await supabase.from("memberships").select("plan_id, expires_at").eq("user_id", user.id).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
    current = data;
  }
  const rows: { label: string; get: (p: (typeof plans)[number]) => string | boolean }[] = [
    { label: "Membership-eligible products", get: (p) => (p.all_eligible_products ? "All eligible" : `${p.membership_products.length} selected`) },
    { label: "Downloads per day", get: (p) => (p.daily_download_limit ? String(p.daily_download_limit) : "Unlimited") },
    { label: "Total download cap", get: (p) => (p.total_download_limit ? String(p.total_download_limit) : "None") },
    { label: "Discount on other products", get: (p) => (p.store_discount_percent ? `${p.store_discount_percent}%` : false) },
    { label: "Access duration", get: (p) => (p.interval === "lifetime" ? "Lifetime" : `${p.duration_days} days`) },
    { label: "Renewable", get: (p) => p.renewal_enabled },
  ];

  return (
    <div className="container-page py-12">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-4xl font-extrabold tracking-tight">
          Membership <span className="brand-gradient-text">plans</span>
        </h1>
        <p className="mt-3 text-muted">Download membership-eligible products within your plan&apos;s limits and save on everything else. Not every product is included — look for the “Members” badge.</p>
      </div>
      {current ? (
        <p className="mx-auto mt-6 max-w-xl rounded-lg bg-green-50 p-3 text-center text-sm text-success">
          Your membership is active until {current.expires_at ? formatDate(current.expires_at) : "forever (lifetime)"}. <Link href="/account/membership" className="font-semibold underline">Manage</Link>
        </p>
      ) : null}

      {plans.length === 0 ? (
        <div className="mt-10">
          <EmptyState title="No membership plans are available right now" />
        </div>
      ) : (
        <ul className="mt-10 grid gap-6 lg:grid-cols-3">
          {plans.map((p) => {
            const price = convertFromBdt(Number(p.sale_price ?? p.price), currency, settings.currency.usd_rate);
            const regular = convertFromBdt(Number(p.price), currency, settings.currency.usd_rate);
            const isCurrent = current?.plan_id === p.id;
            return (
              <li key={p.id}>
                <Card className={cn("relative flex h-full flex-col p-6", p.is_popular && "ring-2 ring-brand-600")}>
                  {p.is_popular ? <Badge tone="brand" className="absolute -top-3 left-6 bg-brand-600 text-white">Most popular</Badge> : null}
                  <h2 className="text-lg font-bold">{p.name}</h2>
                  <p className="mt-1 text-sm text-muted">{p.description}</p>
                  <p className="mt-5 flex items-baseline gap-2">
                    <span className="text-4xl font-extrabold">{formatMoney(price, currency)}</span>
                    {p.sale_price != null && Number(p.sale_price) < Number(p.price) ? <del className="text-sm text-muted">{formatMoney(regular, currency)}</del> : null}
                  </p>
                  <p className="text-sm text-muted">{p.interval === "lifetime" ? "one-time payment" : p.interval === "monthly" ? "per month" : "per year"}</p>
                  <div className="my-6 flex-1">
                    <PlanBenefits items={p.benefits} />
                  </div>
                  <Link
                    href={user ? `/checkout?plan=${p.slug}` : `/login?next=${encodeURIComponent(`/checkout?plan=${p.slug}`)}`}
                    className={cn(buttonVariants({ size: "lg", variant: p.is_popular ? "primary" : "gradientOutline" }), "w-full")}
                  >
                    {isCurrent ? (p.interval === "lifetime" ? "Current plan" : "Renew") : current ? "Switch to this plan" : "Get started"}
                  </Link>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {plans.length ? (
        <SingleVsMembership plans={plans} eligible={eligible ?? []} currency={currency} usdRate={settings.currency.usd_rate} />
      ) : null}
      {plans.length ? (
        <section className="mt-16" aria-labelledby="compare">
          <h2 id="compare" className="mb-5 text-2xl font-bold tracking-tight">
            Compare plans
          </h2>
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="bg-surface">
                  <th className="p-3 text-left font-semibold">Feature</th>
                  {plans.map((p) => (
                    <th key={p.id} className="p-3 text-left font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-t border-line">
                    <td className="p-3 text-muted">{r.label}</td>
                    {plans.map((p) => {
                      const v = r.get(p);
                      return (
                        <td key={p.id} className="p-3">
                          {v === true ? <Check className="size-4 text-success" aria-label="Yes" /> : v === false ? <Minus className="size-4 text-muted" aria-label="No" /> : v}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      <FaqList title="Membership questions" />
    </div>
  );
}
