import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Pagination, StatusBadge, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";
import { RowActions } from "@/components/admin/row-actions";
import { cancelOrderAction } from "@/actions/admin/orders";

export const dynamic = "force-dynamic";
const PER = 30;
const STATUSES = ["pending", "paid", "failed", "cancelled", "refunded", "partially_refunded"] as const;

export default async function AdminOrders({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; method?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  let q = db.from("orders").select("id, order_number, customer_name, customer_email, total, currency, status, payment_method, kind, created_at", { count: "exact" });
  if (sp.q) {
    const t = sp.q.replace(/[%_,()]/g, " ").trim().slice(0, 80);
    q = q.or(`order_number.ilike.%${t}%,customer_email.ilike.%${t}%,customer_name.ilike.%${t}%`);
  }
  if (sp.status && (STATUSES as readonly string[]).includes(sp.status)) q = q.eq("status", sp.status as (typeof STATUSES)[number]);
  if (sp.method) q = q.eq("payment_method", sp.method.slice(0, 20));
  const { data, count } = await q.order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  const href = (p: number) => `/admin/orders?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.status ? { status: sp.status } : {}), ...(sp.method ? { method: sp.method } : {}), page: String(p) })}`;

  return (
    <div>
      <PageHeader title="Orders" description={`${count ?? 0} orders`} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Order #, email or name" className="h-10 w-64 rounded-lg border border-line bg-white px-3 text-sm" />
        <select name="status" defaultValue={sp.status ?? ""} className="h-10 rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </select>
        <select name="method" defaultValue={sp.method ?? ""} className="h-10 rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">All methods</option>
          {["sslcommerz", "bkash", "stripe", "bkash_manual", "nagad_manual", "manual"].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <button className={buttonVariants({ variant: "outline" })}>Filter</button>
      </form>
      <Table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Date</th>
            <th>Customer</th>
            <th>Type</th>
            <th>Total</th>
            <th>Method</th>
            <th>Status</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((o) => (
            <tr key={o.id}>
              <td>
                <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-semibold text-brand-700">
                  {o.order_number}
                </Link>
              </td>
              <td>{formatDate(o.created_at, true)}</td>
              <td>
                {o.customer_name}
                <div className="text-xs text-muted">{o.customer_email}</div>
              </td>
              <td className="capitalize">{o.kind}</td>
              <td>{formatMoney(Number(o.total), o.currency as Currency)}</td>
              <td>{o.payment_method}</td>
              <td>
                <StatusBadge status={o.status} />
              </td>
              <td>
                <RowActions
                  editHref={`/admin/orders/${o.id}`}
                  editLabel="View"
                  {...(o.status === "pending" || o.status === "failed" ? { deleteAction: cancelOrderAction, id: o.id, idField: "order_id", deleteLabel: "Cancel", confirm: `Cancel unpaid order ${o.order_number}?` } : {})}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={href} />
    </div>
  );
}
