import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { setMembershipAutoRenewAction } from "@/actions/account";
import { PlanBenefits } from "@/components/home/sections";
import { Card, EmptyState, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export default async function MyMembershipPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: mems }, { data: orders }] = await Promise.all([
    supabase.from("memberships").select("*, membership_plans(*), membership_history(action, new_expires_at, created_at)").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("orders").select("id, order_number, total, currency, status, created_at").eq("user_id", user.id).eq("kind", "membership").order("created_at", { ascending: false }),
  ]);
  const now = new Date();
  const active = (mems ?? []).find((m) => m.status === "active" && (!m.expires_at || new Date(m.expires_at) > now));

  return (
    <div>
      <PageHeader title="My Membership" actions={<Link href="/membership" className={buttonVariants({ variant: "outline" })}>Compare plans</Link>} />
      {active ? (
        <Card className="p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <p className="text-sm text-muted">Current plan</p>
              <h2 className="text-2xl font-bold">{active.membership_plans?.name}</h2>
              <p className="mt-1 text-sm">
                {active.expires_at ? (
                  <>
                    Access until <strong>{formatDate(active.expires_at)}</strong> ({Math.max(0, Math.ceil((+new Date(active.expires_at) - +now) / 86400000))} days left)
                  </>
                ) : (
                  <strong>Lifetime access</strong>
                )}
              </p>
              <p className="mt-1 text-sm text-muted">Downloads used: {active.downloads_used}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {active.membership_plans?.interval !== "lifetime" && active.membership_plans?.renewal_enabled ? (
                <Link href={`/checkout?plan=${active.membership_plans.slug}`} className={buttonVariants()}>
                  Renew now
                </Link>
              ) : null}
              <Link href="/membership" className={buttonVariants({ variant: "outline" })}>
                Upgrade / change plan
              </Link>
              {active.membership_plans?.interval !== "lifetime" ? (
                <form action={setMembershipAutoRenewAction}>
                  <input type="hidden" name="membershipId" value={active.id} />
                  <input type="hidden" name="cancel" value={active.cancelled_at ? "0" : "1"} />
                  <button className={buttonVariants({ variant: "ghost", className: active.cancelled_at ? "" : "text-danger" })}>
                    {active.cancelled_at ? "Resume membership" : "Cancel membership"}
                  </button>
                </form>
              ) : null}
            </div>
          </div>
          {active.cancelled_at ? <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-warning">Cancelled on {formatDate(active.cancelled_at)} — you keep access until the end of the paid period and won&apos;t be reminded to renew.</p> : null}
          <div className="mt-6 border-t border-line pt-5">
            <PlanBenefits items={active.membership_plans?.benefits ?? []} />
          </div>
        </Card>
      ) : (
        <EmptyState title="You don't have an active membership" description="Members download eligible products and get discounts on everything else." action={<Link href="/membership" className={buttonVariants()}>View plans</Link>} />
      )}

      {mems?.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Membership history</h2>
          <Table>
            <thead>
              <tr>
                <th>Plan</th>
                <th>Started</th>
                <th>Expires</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {mems.map((m) => (
                <tr key={m.id}>
                  <td>{m.membership_plans?.name}</td>
                  <td>{formatDate(m.started_at)}</td>
                  <td>{m.expires_at ? formatDate(m.expires_at) : "Lifetime"}</td>
                  <td>
                    <StatusBadge status={m.status === "active" && m.expires_at && new Date(m.expires_at) <= now ? "expired" : m.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}

      {orders?.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Membership purchases</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-white text-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 p-3">
                <Link href={`/account/orders/${o.id}`} className="font-mono text-xs font-semibold">{o.order_number}</Link>
                <span>{formatDate(o.created_at)}</span>
                <span>{formatMoney(Number(o.total), o.currency as Currency)}</span>
                <StatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
