import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, Card } from "@/components/ui/misc";
import { Field, Input, Select } from "@/components/ui/form";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";
import { resolvePaymentReviewAction } from "@/actions/admin/orders";

const explain: Record<string, string> = {
  late_payment_cancelled_order: "Money arrived after the order was cancelled.",
  payment_on_refunded_order: "Money arrived for an order that was already refunded.",
  duplicate_payment: "The customer paid twice for the same order.",
  amount_mismatch: "Paid amount is different from the order total.",
  currency_mismatch: "Paid in a different currency.",
  order_payment_mismatch: "Payment record doesn't match the order.",
  order_not_payable: "The order is in a state that can't be paid.",
};

/** Exceptional payments that were NOT applied automatically. No access was granted for any of these. */
export async function PaymentReviewQueue() {
  const { data } = await createAdminClient()
    .from("payment_reviews")
    .select("*, orders(order_number, customer_email)")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = data ?? [];
  return (
    <Card className="p-5" id="review-queue">
      <h2 className="flex items-center gap-2 font-semibold">
        Payment review queue {rows.length ? <Badge tone="danger">{rows.length} open</Badge> : <Badge tone="success">empty</Badge>}
      </h2>
      <p className="mt-1 text-sm text-muted">Payments that were not applied automatically. No downloads or access were granted. Check each one in the provider dashboard, refund or handle it, then close it here.</p>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg border border-line p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{r.reason.replace(/_/g, " ")}</span>
              <span className="text-xs text-muted">
                {formatDate(r.created_at, true)}
                {r.seen_count > 1 ? ` · reported ${r.seen_count}×` : ""}
              </span>
            </div>
            <p className="text-muted">{explain[r.reason] ?? ""}</p>
            <p className="mt-1">
              {r.provider} · paid {r.amount != null ? formatMoney(Number(r.amount), (r.currency ?? "BDT") as Currency) : "?"}
              {r.expected_amount != null ? ` · order total ${formatMoney(Number(r.expected_amount), (r.expected_currency ?? "BDT") as Currency)}` : ""}
              {r.provider_txn_id ? <> · TrxID <span className="font-mono">{r.provider_txn_id}</span></> : null}
              {r.order_id && r.orders ? (
                <>
                  {" · "}
                  <Link href={`/admin/orders/${r.order_id}`} className="font-mono text-brand-700">
                    {r.orders.order_number}
                  </Link>{" "}
                  ({r.order_status}) {r.orders.customer_email}
                </>
              ) : null}
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-semibold text-brand-700">Close this item</summary>
              <AdminForm action={resolvePaymentReviewAction} className="mt-2 grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={r.id} />
                <Field label="Outcome" name="status">
                  <Select id={`s-${r.id}`} name="status" defaultValue="resolved">
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                  </Select>
                </Field>
                <Field label="What did you do?" name="note">
                  <Input id={`n-${r.id}`} name="note" required placeholder="Refunded in bKash on 30 Nov, TrxID …" />
                </Field>
              </AdminForm>
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}
