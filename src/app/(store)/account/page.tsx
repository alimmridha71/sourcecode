import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { markNotificationsReadAction } from "@/actions/account";
import { Alert, Card, EmptyState, PageHeader, Stat, StatusBadge } from "@/components/ui/misc";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export default async function AccountOverview({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const [orders, ents, mems, notes, downloads] = await Promise.all([
    supabase.from("orders").select("id, order_number, total, currency, status, created_at", { count: "exact" }).eq("user_id", user.id).order("created_at", { ascending: false }).limit(5),
    supabase.from("entitlements").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "active"),
    supabase.from("memberships").select("id, expires_at, membership_plans(name)").eq("user_id", user.id).eq("status", "active"),
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
    supabase.from("download_logs").select("id, created_at, products(title)").eq("user_id", user.id).order("created_at", { ascending: false }).limit(5),
  ]);
  const paidCount = (orders.data ?? []).filter((o) => o.status === "paid").length;
  const activeMems = (mems.data ?? []).filter((m) => !m.expires_at || new Date(m.expires_at) > new Date());
  const unread = (notes.data ?? []).filter((n) => !n.read_at).length;

  return (
    <div>
      <PageHeader title={`Hi, ${user.profile.full_name?.split(" ")[0] || "there"}`} description="Here's what's happening with your account." />
      {sp.error === "forbidden" ? <Alert tone="error" className="mb-4">You don&apos;t have permission to view that page.</Alert> : null}
      {sp.reset ? <Alert tone="success" className="mb-4">Your password was updated.</Alert> : null}
      {!user.emailConfirmed ? <Alert tone="warning" className="mb-4">Please verify your email address to secure your account.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total orders" value={orders.count ?? 0} hint={`${paidCount} paid (recent)`} />
        <Stat label="Available downloads" value={ents.count ?? 0} />
        <Stat label="Active memberships" value={activeMems.length} hint={activeMems[0] ? activeMems[0].membership_plans?.name : undefined} />
        <Stat label="Unread notifications" value={unread} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recent orders</h2>
            <Link href="/account/orders" className="text-sm text-brand-700">View all</Link>
          </div>
          {orders.data?.length ? (
            <ul className="divide-y divide-line text-sm">
              {orders.data.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Link href={`/account/orders/${o.id}`} className="font-mono text-xs font-semibold hover:text-brand-700">{o.order_number}</Link>
                  <span className="text-muted">{formatDate(o.created_at)}</span>
                  <span>{formatMoney(Number(o.total), o.currency as Currency)}</span>
                  <StatusBadge status={o.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No orders yet" action={<Link href="/products" className="font-semibold text-brand-700">Start shopping</Link>} />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recent activity</h2>
            {unread ? (
              <form action={markNotificationsReadAction}>
                <button className="text-sm text-brand-700">Mark all read</button>
              </form>
            ) : null}
          </div>
          <ul className="space-y-3 text-sm">
            {(notes.data ?? []).map((n) => (
              <li key={n.id} className={`rounded-lg p-3 ${n.read_at ? "bg-surface" : "bg-brand-50"}`}>
                <p className="font-medium">{n.title}</p>
                {n.body ? <p className="text-muted">{n.body}</p> : null}
                <p className="mt-1 text-xs text-muted">{formatDate(n.created_at, true)}</p>
              </li>
            ))}
            {(downloads.data ?? []).map((d) => (
              <li key={d.id} className="rounded-lg bg-surface p-3">
                Downloaded <span className="font-medium">{d.products?.title ?? "a product"}</span>
                <p className="mt-1 text-xs text-muted">{formatDate(d.created_at, true)}</p>
              </li>
            ))}
            {!notes.data?.length && !downloads.data?.length ? <li className="text-muted">No activity yet.</li> : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}
