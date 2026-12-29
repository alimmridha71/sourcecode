import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Card, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { ConfirmSubmit } from "@/components/ui/submit-button";
import { confirmManualPaymentAction, rejectManualPaymentAction } from "@/actions/admin/orders";
import { cancelOrderAction, manualMarkPaidAction, refundOrderAction, resendInvoiceAction, saveOrderNoteAction, setOrderAccessAction, verifyPaymentAction } from "@/actions/admin/orders";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminOrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: o }, { data: events }, { data: ents }, { data: logs }] = await Promise.all([
    db.from("orders").select("*, order_items(*), payments(*), invoices(invoice_number), profiles!orders_user_id_fkey(id, email, full_name)").eq("id", id).maybeSingle(),
    db.from("payment_events").select("*").eq("order_id", id).order("created_at", { ascending: false }),
    db.from("entitlements").select("id, status, downloads_used, download_limit, products(title)").eq("order_id", id),
    db.from("audit_logs").select("*").eq("entity_type", "order").eq("entity_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (!o) notFound();
  const c = o.currency as Currency;
  const captured = o.payments.find((p) => p.status === "succeeded" || p.status === "refunded");
  const refundable = captured ? Number(captured.amount) - Number(captured.refunded_amount) : 0;
  const walletPending = o.payments.find((p) => p.provider.endsWith("_manual") && p.status === "pending");
  const walletInfo = (walletPending?.raw_init ?? {}) as { sender_number?: string; paid_to?: string; wallet?: string; submitted_at?: string };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Order ${o.order_number}`}
        description={`${formatDate(o.created_at, true)} · ${o.kind} · ${o.payment_method}${o.invoices ? ` · ${o.invoices.invoice_number}` : ""}`}
        actions={<StatusBadge status={o.status} />}
      />

      {walletPending ? (
        <Card className="border-2 border-amber-300 bg-amber-50 p-5">
          <h2 className="text-lg font-bold">Verify {walletInfo.wallet ?? "wallet"} payment</h2>
          <p className="mt-1 text-sm text-ink-soft">Open your {walletInfo.wallet ?? "bKash/Nagad"} app → transaction history and look for this payment. Only confirm if the TrxID AND the amount match.</p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
            <div className="rounded-lg bg-white p-3"><dt className="text-muted">TrxID</dt><dd className="font-mono text-base font-bold">{walletPending.provider_txn_id}</dd></div>
            <div className="rounded-lg bg-white p-3"><dt className="text-muted">Amount to expect</dt><dd className="text-base font-bold">{formatMoney(Number(walletPending.amount), walletPending.currency as Currency)}</dd></div>
            <div className="rounded-lg bg-white p-3"><dt className="text-muted">Sent from</dt><dd className="font-mono text-base">{walletInfo.sender_number}</dd></div>
            <div className="rounded-lg bg-white p-3"><dt className="text-muted">Sent to · submitted</dt><dd>{walletInfo.paid_to} · {walletInfo.submitted_at ? formatDate(walletInfo.submitted_at, true) : "—"}</dd></div>
          </dl>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <AdminForm action={confirmManualPaymentAction} submitLabel="Confirm payment & give access">
              <input type="hidden" name="payment_id" value={walletPending.id} />
              <Checkbox name="confirm" label={`I found TrxID ${walletPending.provider_txn_id} for ${formatMoney(Number(walletPending.amount), walletPending.currency as Currency)} in my app`} required />
            </AdminForm>
            <AdminForm action={rejectManualPaymentAction} submitLabel="Reject" submitVariant="danger">
              <input type="hidden" name="payment_id" value={walletPending.id} />
              <Field label="Reason (sent to the customer)" name="reason">
                <Input id="reject-reason" name="reason" placeholder="TrxID not found / amount did not match" />
              </Field>
            </AdminForm>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="mb-3 font-semibold">Items</h2>
          <Table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Unit</th>
                <th>Discount</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {o.order_items.map((i) => (
                <tr key={i.id}>
                  <td>{i.product_id ? <Link href={`/admin/products/${i.product_id}`} className="hover:text-brand-700">{i.title}</Link> : i.title}</td>
                  <td>{i.quantity}</td>
                  <td>{formatMoney(Number(i.unit_price), c)}</td>
                  <td>{formatMoney(Number(i.discount), c)}</td>
                  <td>{formatMoney(Number(i.line_total), c)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatMoney(Number(o.subtotal), c)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Membership discount</dt><dd>−{formatMoney(Number(o.membership_discount), c)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Coupon {o.coupon_code ?? ""}</dt><dd>−{formatMoney(Number(o.discount_total), c)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd>{formatMoney(Number(o.tax_total), c)}</dd></div>
            <div className="flex justify-between border-t border-line pt-1 font-bold"><dt>Total</dt><dd>{formatMoney(Number(o.total), c)}</dd></div>
          </dl>
        </Card>
        <Card className="p-5 text-sm">
          <h2 className="mb-3 font-semibold">Customer</h2>
          <p>{o.customer_name}</p>
          <p className="text-muted">{o.customer_email}</p>
          <p className="text-muted">{o.customer_phone}</p>
          {o.profiles ? (
            <Link href={`/admin/customers/${o.profiles.id}`} className="mt-2 inline-block font-semibold text-brand-700">
              View customer →
            </Link>
          ) : (
            <p className="mt-2 text-xs text-warning">Guest order — entitlements are granted when the buyer verifies this email.</p>
          )}
          <p className="mt-3 text-xs text-muted">IP: {o.client_ip ?? "—"}</p>
          <div className="mt-4 border-t border-line pt-4">
            <AdminForm action={saveOrderNoteAction} submitLabel="Save note" submitVariant="outline">
              <input type="hidden" name="order_id" value={o.id} />
              <Field label="Internal note" name="admin_note">
                <Textarea id="admin_note" name="admin_note" rows={3} defaultValue={o.admin_note ?? ""} />
              </Field>
            </AdminForm>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Payment transactions</h2>
        <Table>
          <thead>
            <tr>
              <th>Created</th>
              <th>Provider</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Provider txn</th>
              <th>Verified</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {o.payments.map((p) => (
              <tr key={p.id}>
                <td>{formatDate(p.created_at, true)}</td>
                <td>{p.provider}</td>
                <td>
                  {formatMoney(Number(p.amount), p.currency as Currency)}
                  {Number(p.refunded_amount) > 0 ? <div className="text-xs text-danger">refunded {formatMoney(Number(p.refunded_amount), p.currency as Currency)}</div> : null}
                </td>
                <td>
                  <StatusBadge status={p.status} />
                  {p.failure_reason ? <div className="max-w-48 text-xs text-danger">{p.failure_reason}</div> : null}
                </td>
                <td className="font-mono text-xs">{p.provider_txn_id ?? p.provider_session_id ?? "—"}</td>
                <td>{p.verified_at ? formatDate(p.verified_at, true) : "—"}</td>
                <td>
                  {["sslcommerz", "bkash", "stripe"].includes(p.provider) && p.status !== "succeeded" ? (
                    <AdminForm action={verifyPaymentAction} submitLabel="Verify with provider" submitVariant="outline" className="space-y-1">
                      <input type="hidden" name="payment_id" value={p.id} />
                    </AdminForm>
                  ) : null}
                </td>
              </tr>
            ))}
            {!o.payments.length ? (
              <tr>
                <td colSpan={7} className="text-center text-muted">No payment attempts.</td>
              </tr>
            ) : null}
          </tbody>
        </Table>
        {events?.length ? (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium">Provider events ({events.length})</summary>
            <ul className="mt-2 space-y-2">
              {events.map((e) => (
                <li key={e.id} className="rounded-lg bg-surface p-3">
                  <p className="font-mono text-xs">
                    {formatDate(e.created_at, true)} · {e.provider} · {e.event_type} · {e.processed ? "processed" : "unprocessed"} {e.error ? `· ${e.error}` : ""}
                  </p>
                  <pre className="mt-1 max-h-40 overflow-auto text-[11px] text-muted">{JSON.stringify(e.payload, null, 2)}</pre>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        {o.status === "pending" || o.status === "failed" ? (
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Manual payment confirmation</h2>
            <p className="mb-3 text-sm text-muted">Use only after you have independently verified the money arrived (e.g. bank statement). This is recorded in the audit log with your account.</p>
            <AdminForm action={manualMarkPaidAction} submitLabel="Confirm payment" submitVariant="danger">
              <input type="hidden" name="order_id" value={o.id} />
              <Field label="Reference / transaction ID" name="reference">
                <Input id="reference" name="reference" />
              </Field>
              <Field label="How was it verified?" name="reason">
                <Textarea id="reason" name="reason" required minLength={10} rows={2} />
              </Field>
              <Checkbox name="confirm" label={`I confirm ${formatMoney(Number(o.total), c)} was received.`} required />
            </AdminForm>
            <form action={cancelOrderAction} className="mt-4">
              <input type="hidden" name="order_id" value={o.id} />
              <ConfirmSubmit message="Cancel this order?" variant="ghost" className="text-danger">Cancel order</ConfirmSubmit>
            </form>
          </Card>
        ) : null}

        {captured && (o.status === "paid" || o.status === "partially_refunded") ? (
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Refund</h2>
            <p className="mb-3 text-sm text-muted">A full refund revokes this order&apos;s downloads, licenses and membership.</p>
            <AdminForm action={refundOrderAction} submitLabel="Process refund" submitVariant="danger">
              <input type="hidden" name="order_id" value={o.id} />
              <Field label={`Amount (max ${formatMoney(refundable, c)})`} name="amount">
                <Input id="amount" name="amount" type="number" step="0.01" min="0.01" max={refundable} defaultValue={refundable} required />
              </Field>
              <Field label="Reason" name="reason">
                <Input id="reason-r" name="reason" required />
              </Field>
              <Checkbox name="record_only" label="Record only (refund already made in the provider dashboard)" />
            </AdminForm>
          </Card>
        ) : null}

        {o.status === "paid" ? (
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Access &amp; invoice</h2>
            <ul className="mb-4 space-y-1 text-sm">
              {(ents ?? []).map((e) => (
                <li key={e.id} className="flex justify-between">
                  <span>{e.products?.title}</span>
                  <span>
                    <StatusBadge status={e.status} /> <span className="text-xs text-muted">{e.downloads_used}{e.download_limit ? `/${e.download_limit}` : ""} downloads</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <form action={setOrderAccessAction}>
                <input type="hidden" name="order_id" value={o.id} />
                <input type="hidden" name="revoke" value="1" />
                <ConfirmSubmit message="Revoke download access for this order?" variant="outline" size="sm">Revoke access</ConfirmSubmit>
              </form>
              <form action={setOrderAccessAction}>
                <input type="hidden" name="order_id" value={o.id} />
                <input type="hidden" name="revoke" value="0" />
                <ConfirmSubmit message="Restore access?" variant="outline" size="sm">Restore access</ConfirmSubmit>
              </form>
              <AdminForm action={resendInvoiceAction} submitLabel="Resend invoice email" submitVariant="outline" className="contents">
                <input type="hidden" name="order_id" value={o.id} />
              </AdminForm>
            </div>
          </Card>
        ) : null}
      </div>

      {logs?.length ? (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Audit trail</h2>
          <ul className="space-y-1 text-sm">
            {logs.map((l) => (
              <li key={l.id} className="font-mono text-xs">
                {formatDate(l.created_at, true)} · {l.action} · {JSON.stringify(l.metadata)}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
