import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data/settings";
import { Card, StatusBadge } from "@/components/ui/misc";
import { PrintButton } from "@/components/dashboard/print-button";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUser();
  const supabase = await createClient();
  // RLS ensures customers can only read their own orders.
  const { data: o } = await supabase.from("orders").select("*, order_items(*), invoices(invoice_number, issued_at), payments(provider, status, provider_txn_id, verified_at)").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!o) notFound();
  const s = await getSettings();
  const c = o.currency as Currency;
  const invoice = o.invoices;
  const billing = o.billing as Record<string, string | null>;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <h1 className="text-2xl font-bold">Order {o.order_number}</h1>
        {invoice ? <PrintButton /> : null}
      </div>
      <Card className="p-6 sm:p-8 print:border-0 print:shadow-none">
        <div className="flex flex-col justify-between gap-6 sm:flex-row">
          <div>
            <p className="brand-gradient-text text-2xl font-extrabold">{s.brand.name}</p>
            <p className="mt-1 text-sm text-muted">{s.contact.address}</p>
            <p className="text-sm text-muted">{s.contact.email}</p>
          </div>
          <div className="text-sm sm:text-right">
            <p className="text-lg font-bold">{invoice ? `Invoice ${invoice.invoice_number}` : "Order summary"}</p>
            <p className="text-muted">Order: {o.order_number}</p>
            <p className="text-muted">Date: {formatDate(invoice?.issued_at ?? o.created_at)}</p>
            <p className="mt-1">
              <StatusBadge status={o.status} />
            </p>
          </div>
        </div>
        <div className="mt-6 text-sm">
          <p className="font-semibold">Billed to</p>
          <p>{o.customer_name}</p>
          <p className="text-muted">{o.customer_email} · {o.customer_phone}</p>
          {billing.company ? <p className="text-muted">{billing.company}</p> : null}
          {billing.address ? <p className="text-muted">{[billing.address, billing.city, billing.country].filter(Boolean).join(", ")}</p> : null}
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-2">Item</th>
                <th className="py-2">Qty</th>
                <th className="py-2 text-right">Price</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {o.order_items.map((i) => (
                <tr key={i.id} className="border-b border-line">
                  <td className="py-2">{i.title}</td>
                  <td className="py-2">{i.quantity}</td>
                  <td className="py-2 text-right">{formatMoney(Number(i.unit_price), c)}</td>
                  <td className="py-2 text-right">{formatMoney(Number(i.line_total), c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(Number(o.subtotal), c)}</dd></div>
          {Number(o.membership_discount) > 0 ? <div className="flex justify-between"><dt className="text-muted">Membership discount</dt><dd>−{formatMoney(Number(o.membership_discount), c)}</dd></div> : null}
          {Number(o.discount_total) > 0 ? <div className="flex justify-between"><dt className="text-muted">Coupon {o.coupon_code}</dt><dd>−{formatMoney(Number(o.discount_total), c)}</dd></div> : null}
          {Number(o.tax_total) > 0 ? <div className="flex justify-between"><dt className="text-muted">{s.tax.label}</dt><dd>{formatMoney(Number(o.tax_total), c)}</dd></div> : null}
          <div className="flex justify-between border-t border-line pt-2 text-base font-bold"><dt>Total</dt><dd>{formatMoney(Number(o.total), c)}</dd></div>
        </dl>
        <div className="mt-6 text-xs text-muted">
          {o.payments.filter((p) => p.status === "succeeded").map((p) => (
            <p key={p.provider_txn_id ?? p.provider}>
              Paid via {p.provider} · Transaction {p.provider_txn_id} · Verified {formatDate(p.verified_at, true)}
            </p>
          ))}
        </div>
      </Card>
    </div>
  );
}
