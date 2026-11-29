import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { integrationStatus } from "@/lib/env";
import { imageStorageAvailable, storageMode } from "@/lib/cloudflare/r2";
import { BarChart } from "@/components/admin/bar-chart";
import { Alert, Card, PageHeader, Stat, StatusBadge, Table } from "@/components/ui/misc";
import { formatDate, formatMoney, round2, type Currency } from "@/lib/utils";

export const dynamic = "force-dynamic";

function lastMonths(n: number) {
  const out: { key: string; label: string; start: Date }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleString("en", { month: "short" }), start: d });
  }
  return out;
}

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const db = createAdminClient();
  const settings = await getSettings();
  const months = lastMonths(12);
  const since = months[0].start.toISOString();
  const monthStart = months[months.length - 1].start.toISOString();

  const [paid, pending, completedCount, customers, members, products, downloads, recentPayments, newUsers, topProducts] = await Promise.all([
    db.from("orders").select("total, currency, paid_at").eq("status", "paid").gte("paid_at", since).limit(50000),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "paid"),
    db.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "customer"),
    db.from("memberships").select("id, expires_at").eq("status", "active"),
    db.from("products").select("id", { count: "exact", head: true }).neq("status", "archived"),
    db.from("download_logs").select("id", { count: "exact", head: true }),
    db.from("payments").select("id, provider, amount, currency, status, created_at, orders(id, order_number, customer_email)").order("created_at", { ascending: false }).limit(8),
    db.from("profiles").select("created_at").gte("created_at", since).limit(50000),
    db.from("products").select("id, title, sales_count, effective_price").order("sales_count", { ascending: false }).limit(5),
  ]);
  const { count: totalOrders } = await db.from("orders").select("id", { count: "exact", head: true });
  const { count: walletToVerify } = await db.from("payments").select("id", { count: "exact", head: true }).in("provider", ["bkash_manual", "nagad_manual"]).eq("status", "pending");
  const { data: allPaid } = await db.from("orders").select("total, currency").eq("status", "paid").limit(100000);

  const toBdt = (amount: number, currency: string) => (currency === "USD" ? amount * settings.currency.usd_rate : amount);
  const totalRevenue = round2((allPaid ?? []).reduce((s, o) => s + toBdt(Number(o.total), o.currency), 0));
  const monthRevenue = round2((paid.data ?? []).filter((o) => o.paid_at && o.paid_at >= monthStart).reduce((s, o) => s + toBdt(Number(o.total), o.currency), 0));
  const revenueSeries = months.map((m) => ({
    label: m.label,
    value: round2((paid.data ?? []).filter((o) => o.paid_at?.startsWith(m.key)).reduce((s, o) => s + toBdt(Number(o.total), o.currency), 0)),
  }));
  const salesSeries = months.map((m) => ({ label: m.label, value: (paid.data ?? []).filter((o) => o.paid_at?.startsWith(m.key)).length }));
  const customerSeries = months.map((m) => ({ label: m.label, value: (newUsers.data ?? []).filter((u) => u.created_at.startsWith(m.key)).length }));
  const activeMembers = (members.data ?? []).filter((m) => !m.expires_at || new Date(m.expires_at) > new Date()).length;
  const integ = { ...integrationStatus(), r2: storageMode() !== null, r2PublicAssets: imageStorageAvailable() };
  const missing = Object.entries(integ).filter(([k, v]) => !v && k !== "nagad").map(([k]) => k);

  return (
    <div>
      <PageHeader title="Dashboard" description="All figures are calculated live from the database. Revenue in BDT (USD orders converted at the configured rate)." />
      {error ? <Alert tone="error" className="mb-4">You need super admin permissions for that action.</Alert> : null}
      {walletToVerify ? (
        <Alert tone="warning" className="mb-4" title={`${walletToVerify} bKash/Nagad payment(s) waiting for you to verify`}>
          <Link href="/admin/orders?status=pending" className="font-semibold underline">Open pending orders</Link> and confirm each one after checking your wallet app.
        </Alert>
      ) : null}
      {missing.length ? (
        <Alert tone="warning" className="mb-4" title="Integrations needing credentials">
          {missing.join(", ")} — see <Link href="/admin/settings" className="underline">Settings → Integrations</Link>.
        </Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total revenue" value={formatMoney(totalRevenue)} />
        <Stat label="This month" value={formatMoney(monthRevenue)} />
        <Stat label="Total orders" value={totalOrders ?? 0} hint={`${completedCount.count ?? 0} completed · ${pending.count ?? 0} pending`} />
        <Stat label="Customers" value={customers.count ?? 0} />
        <Stat label="Active members" value={activeMembers} />
        <Stat label="Products" value={products.count ?? 0} />
        <Stat label="Total downloads" value={downloads.count ?? 0} />
        <Stat label="Pending orders" value={pending.count ?? 0} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="mb-4 font-semibold">Revenue (12 months)</h2>
          <BarChart data={revenueSeries} format={(n) => formatMoney(n)} label="Revenue by month" />
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Top-selling products</h2>
          <ol className="space-y-2 text-sm">
            {(topProducts.data ?? []).map((p, i) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <Link href={`/admin/products/${p.id}`} className="line-clamp-1 hover:text-brand-700">
                  {i + 1}. {p.title}
                </Link>
                <span className="shrink-0 text-muted">{p.sales_count} sold</span>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">Sales (paid orders)</h2>
          <BarChart data={salesSeries} label="Paid orders by month" />
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 font-semibold">New customers</h2>
          <BarChart data={customerSeries} label="New customers by month" />
        </Card>
      </div>

      <section className="mt-6">
        <h2 className="mb-3 font-semibold">Recent transactions</h2>
        <Table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Order</th>
              <th>Customer</th>
              <th>Provider</th>
              <th>Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(recentPayments.data ?? []).map((p) => (
              <tr key={p.id}>
                <td>{formatDate(p.created_at, true)}</td>
                <td>
                  {p.orders ? (
                    <Link href={`/admin/orders/${p.orders.id}`} className="font-mono text-xs font-semibold text-brand-700">
                      {p.orders.order_number}
                    </Link>
                  ) : null}
                </td>
                <td>{p.orders?.customer_email}</td>
                <td>{p.provider}</td>
                <td>{formatMoney(Number(p.amount), p.currency as Currency)}</td>
                <td>
                  <StatusBadge status={p.status} />
                </td>
              </tr>
            ))}
            {!recentPayments.data?.length ? (
              <tr>
                <td colSpan={6} className="text-center text-muted">
                  No transactions yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </Table>
      </section>
    </div>
  );
}
