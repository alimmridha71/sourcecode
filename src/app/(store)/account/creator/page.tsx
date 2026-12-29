import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Coins, ExternalLink, Package, Plus, Sparkles, TrendingUp, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { appUrl } from "@/lib/env";
import { getCreatorDashboardData } from "@/lib/data/creators";
import { getSettings } from "@/lib/data/settings";
import { CreatorOnboardingForm } from "@/components/creator/onboarding-form";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { cn, formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Creator Studio" };

export default async function CreatorStudioPage() {
  const [user, settings] = await Promise.all([requireUser("/account/creator"), getSettings()]);
  const isCreator = user.profile.account_type === "creator" && Boolean(user.profile.username);

  if (!isCreator) {
    return (
      <div className="space-y-6">
        <CreatorOnboardingForm
          profile={{
            account_type: user.profile.account_type,
            full_name: user.profile.full_name,
            username: user.profile.username,
            bio: user.profile.bio,
            creator_category: user.profile.creator_category,
            support_price: Number(user.profile.support_price ?? 50),
            avatar_url: user.profile.avatar_url,
            cover_url: user.profile.cover_url,
            social_links: (user.profile.social_links ?? {}) as Record<string, string | null>,
          }}
          appUrl={appUrl()}
        />
      </div>
    );
  }

  const data = await getCreatorDashboardData(user.id);
  const feeRate = user.profile.commission_rate_override ?? settings.creator.platform_fee_percent;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-ink">Creator Studio</h1>
            {user.profile.is_verified ? (
              <Badge tone="brand">
                <CheckCircle2 className="mr-1 size-3.5" aria-hidden /> Verified
              </Badge>
            ) : null}
            {user.profile.creator_suspended ? <Badge tone="danger">Suspended</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted">
            Public page:{" "}
            <Link href={`/c/${user.profile.username}`} className="font-semibold text-brand-700 hover:underline">
              /c/{user.profile.username} <ExternalLink className="inline size-3.5" aria-hidden />
            </Link>{" "}
            · Your commission share: <strong>{100 - Number(feeRate)}%</strong> ({Number(feeRate)}% platform fee)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/account/creator/onboarding" className={buttonVariants({ variant: "outline" })}>
            Edit Page
          </Link>
          <Link href="/account/creator/products/new" className={cn(buttonVariants(), "bg-amber-400 text-ink hover:bg-amber-500")}>
            <Plus className="size-4" aria-hidden /> Upload Digital Product
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-muted">
            <span>Available Balance</span>
            <Wallet className="size-4 text-emerald-600" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{formatMoney(data.stats.availableBalance, "BDT")}</p>
          <Link href="/account/creator/payouts" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
            Withdraw funds <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-muted">
            <span>Net Earnings</span>
            <TrendingUp className="size-4 text-brand-600" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{formatMoney(data.stats.totalNet, "BDT")}</p>
          <p className="mt-1 text-xs text-muted">
            Gross: {formatMoney(data.stats.totalGross, "BDT")} · Fee: {formatMoney(data.stats.totalFee, "BDT")}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-muted">
            <span>Sales &amp; Supports</span>
            <Sparkles className="size-4 text-amber-500" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{data.stats.salesCount}</p>
          <p className="mt-1 text-xs text-muted">Withdrawn: {formatMoney(data.stats.totalWithdrawn, "BDT")}</p>
        </div>

        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-muted">
            <span>My Products</span>
            <Package className="size-4 text-brand-600" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{data.stats.productCount}</p>
          <Link href="/account/creator/products" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
            Manage products <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {/* Recent Earnings */}
      <div className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <Coins className="size-5 text-amber-500" aria-hidden /> Recent Sales &amp; Supports
          </h2>
          <Link href="/account/creator/payouts" className="text-sm font-semibold text-brand-700 hover:underline">
            View all →
          </Link>
        </div>

        {data.earnings.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            No sales or support tips yet. Upload a digital product or share your page <strong>/c/{user.profile.username}</strong>!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">From</th>
                  <th className="py-2 pr-4">Gross</th>
                  <th className="py-2 pr-4">Fee</th>
                  <th className="py-2 pr-4">Your Share</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.earnings.slice(0, 10).map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 pr-4 text-xs text-muted">{formatDate(e.created_at)}</td>
                    <td className="py-2.5 pr-4 font-medium">
                      {e.earning_type === "support_tip" ? "Support Tip" : "Product Sale"}
                    </td>
                    <td className="py-2.5 pr-4 text-muted">{e.supporter_name || "Customer"}</td>
                    <td className="py-2.5 pr-4">{formatMoney(Number(e.gross_amount), "BDT")}</td>
                    <td className="py-2.5 pr-4 text-muted">-{formatMoney(Number(e.platform_fee), "BDT")}</td>
                    <td className="py-2.5 pr-4 font-bold text-emerald-700">+{formatMoney(Number(e.net_amount), "BDT")}</td>
                    <td className="py-2.5">
                      <Badge tone={e.status === "available" ? "success" : "danger"}>{e.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
