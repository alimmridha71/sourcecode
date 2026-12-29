import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getCreatorDashboardData } from "@/lib/data/creators";
import { getSettings } from "@/lib/data/settings";
import { PayoutRequestForm } from "@/components/creator/payout-request-form";
import { Badge } from "@/components/ui/misc";
import { formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Earnings & Payouts" };

const payoutTone: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  paid: "success",
  approved: "brand" as "warning",
  pending: "warning",
  rejected: "danger",
};

export default async function CreatorPayoutsPage() {
  const [user, settings] = await Promise.all([requireUser("/account/creator/payouts"), getSettings()]);
  const data = await getCreatorDashboardData(user.id);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/creator" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden /> Creator Studio
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-ink">Earnings &amp; Payouts</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <span className="text-xs font-semibold uppercase text-muted">Available to Withdraw</span>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">{formatMoney(data.stats.availableBalance, "BDT")}</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <span className="text-xs font-semibold uppercase text-muted">Pending Payouts</span>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">{formatMoney(data.stats.pendingPayouts, "BDT")}</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)]">
          <span className="text-xs font-semibold uppercase text-muted">Total Withdrawn</span>
          <p className="mt-2 text-2xl font-extrabold text-ink">{formatMoney(data.stats.totalWithdrawn, "BDT")}</p>
        </div>
      </div>

      <PayoutRequestForm availableBalance={data.stats.availableBalance} minPayoutBdt={settings.creator.min_payout_bdt} />

      <div className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
        <h2 className="mb-4 text-lg font-bold text-ink">Withdrawal History</h2>
        {data.payouts.length === 0 ? (
          <p className="text-sm text-muted">No withdrawal requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-muted">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Account</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Reference / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 text-xs text-muted">{formatDate(p.created_at)}</td>
                    <td className="py-2.5 pr-4 font-semibold uppercase">{p.method}</td>
                    <td className="py-2.5 pr-4">{p.account_number}</td>
                    <td className="py-2.5 pr-4 font-bold">{formatMoney(Number(p.amount), "BDT")}</td>
                    <td className="py-2.5 pr-4">
                      <Badge tone={payoutTone[p.status] ?? "neutral"}>{p.status}</Badge>
                    </td>
                    <td className="py-2.5 text-xs text-muted">{p.reference_id || p.admin_note || "—"}</td>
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
