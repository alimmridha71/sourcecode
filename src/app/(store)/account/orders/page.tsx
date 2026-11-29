import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { retryPaymentAction } from "@/actions/checkout";
import { Alert, EmptyState, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const { data: orders } = await supabase
    .from("orders")
    .select("id, order_number, created_at, total, currency, status, payment_method, order_items(title), payments(status)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div>
      <PageHeader title="My Orders" />
      {error ? <Alert tone="error" className="mb-4">This order can&apos;t be paid right now. Please contact support.</Alert> : null}
      {orders?.length ? (
        <Table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Date</th>
              <th>Products</th>
              <th>Total</th>
              <th>Payment</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const lastPayment = o.payments.at(-1)?.status ?? "—";
              return (
                <tr key={o.id}>
                  <td className="font-mono text-xs font-semibold">{o.order_number}</td>
                  <td>{formatDate(o.created_at)}</td>
                  <td className="max-w-56 truncate">{o.order_items.map((i) => i.title).join(", ")}</td>
                  <td>{formatMoney(Number(o.total), o.currency as Currency)}</td>
                  <td>
                    <StatusBadge status={lastPayment} />
                  </td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <Link href={`/account/orders/${o.id}`} className="text-sm font-semibold text-brand-700">
                      {o.status === "paid" ? "Invoice" : "View"}
                    </Link>
                    {o.status === "pending" && o.payment_method.endsWith("_manual") ? (
                      <span className="ml-3 text-xs font-semibold text-warning">Awaiting verification</span>
                    ) : (o.status === "pending" || o.status === "failed") && !o.payment_method.endsWith("_manual") ? (
                      <form action={retryPaymentAction} className="ml-3 inline">
                        <input type="hidden" name="orderId" value={o.id} />
                        <button className="text-sm font-semibold text-accent-500">Pay now</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="No orders yet" action={<Link href="/products" className="font-semibold text-brand-700">Browse products</Link>} />
      )}
    </div>
  );
}
