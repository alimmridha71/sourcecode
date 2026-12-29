import { createAdminClient } from "@/lib/supabase/admin";
import { adminProcessPayoutAction } from "@/actions/admin/creators";
import { Badge, PageHeader, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";

const tone: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  paid: "success",
  approved: "warning",
  pending: "warning",
  rejected: "danger",
};

export default async function AdminPayoutsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const db = createAdminClient();
  let q = db
    .from("creator_payouts")
    .select("*, profiles!creator_payouts_creator_id_fkey(full_name, username, email)")
    .order("created_at", { ascending: false });

  if (sp.status && ["pending", "approved", "paid", "rejected"].includes(sp.status)) {
    q = q.eq("status", sp.status);
  }

  const { data: payouts } = await q.limit(100);

  return (
    <div className="space-y-6">
      <PageHeader title="Creator Payouts" description="Review and process creator withdrawal requests (bKash, Nagad, Rocket, Bank)" />

      <form className="flex flex-wrap gap-2">
        <select name="status" defaultValue={sp.status ?? ""} className="h-10 rounded-lg border border-line bg-white px-3 text-sm">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="paid">Paid</option>
          <option value="rejected">Rejected</option>
        </select>
        <button className={buttonVariants({ variant: "outline" })}>Filter</button>
      </form>

      <Table>
        <thead>
          <tr>
            <th>Creator</th>
            <th>Method &amp; Account</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Requested</th>
            <th className="text-right">Process</th>
          </tr>
        </thead>
        <tbody>
          {(payouts ?? []).length === 0 ? (
            <tr>
              <td colSpan={6} className="py-8 text-center text-muted">
                No payout requests found.
              </td>
            </tr>
          ) : (
            (payouts ?? []).map((p) => {
              const prof = p.profiles as { full_name?: string | null; username?: string | null; email?: string } | null;
              return (
                <tr key={p.id}>
                  <td>
                    <div className="font-semibold text-ink">{prof?.full_name || prof?.username || "Creator"}</div>
                    <div className="text-xs text-muted">{prof?.email}</div>
                  </td>
                  <td>
                    <div className="font-semibold uppercase">{p.method}</div>
                    <div className="text-xs text-muted">{p.account_number}</div>
                  </td>
                  <td className="font-bold text-ink">{formatMoney(Number(p.amount), "BDT")}</td>
                  <td>
                    <Badge tone={tone[p.status] ?? "neutral"}>{p.status}</Badge>
                    {p.reference_id ? <div className="mt-1 text-xs text-muted">Ref: {p.reference_id}</div> : null}
                  </td>
                  <td className="text-xs text-muted">{formatDate(p.created_at)}</td>
                  <td>
                    {p.status === "pending" || p.status === "approved" ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <form action={adminProcessPayoutAction} className="flex items-center gap-1">
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="status" value="paid" />
                          <input
                            name="reference_id"
                            placeholder="TrxID / Ref"
                            required
                            className="h-8 w-28 rounded border border-line px-2 text-xs"
                          />
                          <button className={buttonVariants({ size: "sm" })}>Mark Paid</button>
                        </form>
                        <form action={adminProcessPayoutAction} className="flex items-center gap-1">
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="status" value="rejected" />
                          <input
                            name="admin_note"
                            placeholder="Reject reason"
                            className="h-8 w-28 rounded border border-line px-2 text-xs"
                          />
                          <button className={buttonVariants({ variant: "danger", size: "sm" })}>Reject</button>
                        </form>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">{p.admin_note || "Processed"}</span>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </Table>
    </div>
  );
}
