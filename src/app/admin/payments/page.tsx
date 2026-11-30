import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { providers } from "@/lib/payments/registry";
import { getSettings } from "@/lib/data/settings";
import { Badge, Card, PageHeader, Pagination, StatusBadge, Table } from "@/components/ui/misc";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";
import { PaymentReviewQueue } from "@/components/admin/payment-review-queue";

export const dynamic = "force-dynamic";
const PER = 40;

export default async function AdminPayments({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  let q = db.from("payments").select("*, orders(id, order_number, customer_email)", { count: "exact" });
  if (sp.status) q = q.eq("status", sp.status as "succeeded");
  const [{ data, count }, settings] = await Promise.all([q.order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1), getSettings()]);

  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description="Every payment attempt and its provider verification." />
      <PaymentReviewQueue />
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Payment providers</h2>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {Object.values(providers).map((p) => (
            <li key={p.id} className="rounded-lg border border-line p-3 text-sm">
              <p className="font-semibold">{p.label}</p>
              <p className="text-xs text-muted">{p.currencies.join(", ")}</p>
              <p className="mt-2 flex flex-wrap gap-1">
                {p.isConfigured() ? <Badge tone="success">credentials set</Badge> : <Badge tone="danger">not configured</Badge>}
                {settings.payments[p.id] === false ? <Badge>disabled in settings</Badge> : null}
              </p>
              {p.unavailableReason ? <p className="mt-2 text-xs text-muted">{p.unavailableReason}</p> : null}
            </li>
          ))}
        </ul>
      </Card>
      <div className="flex gap-2 text-sm">
        {["", "succeeded", "pending", "failed", "refunded"].map((s) => (
          <Link key={s} href={s ? `/admin/payments?status=${s}` : "/admin/payments"} className={`rounded-full border px-3 py-1 ${sp.status === s || (!sp.status && !s) ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white"}`}>
            {s || "all"}
          </Link>
        ))}
      </div>
      <Table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Order</th>
            <th>Provider</th>
            <th>Amount</th>
            <th>Status</th>
            <th>Txn</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((p) => (
            <tr key={p.id}>
              <td>{formatDate(p.created_at, true)}</td>
              <td>
                {p.orders ? (
                  <Link href={`/admin/orders/${p.orders.id}`} className="font-mono text-xs font-semibold text-brand-700">
                    {p.orders.order_number}
                  </Link>
                ) : null}
                <div className="text-xs text-muted">{p.orders?.customer_email}</div>
              </td>
              <td>{p.provider}</td>
              <td>{formatMoney(Number(p.amount), p.currency as Currency)}</td>
              <td>
                <StatusBadge status={p.status} />
              </td>
              <td className="font-mono text-xs">{p.provider_txn_id ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={(n) => `/admin/payments?page=${n}${sp.status ? `&status=${sp.status}` : ""}`} />
    </div>
  );
}
