import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Card, PageHeader, StatusBadge } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/form";
import { setTicketStatusAction, staffReplyAction } from "@/actions/admin/catalog-extras";
import { formatDate } from "@/lib/utils";
import { RowActions } from "@/components/admin/row-actions";
import { deleteTicketAction } from "@/actions/admin/manage";

export const dynamic = "force-dynamic";

export default async function AdminTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: t } = await createAdminClient().from("support_tickets").select("*, support_messages(*), profiles(id, email, full_name), orders(id, order_number)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const msgs = [...t.support_messages].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
  return (
    <div className="space-y-4">
      <PageHeader
        title={t.subject}
        description={`${t.ticket_number} · ${t.profiles?.email ?? ""} · opened ${formatDate(t.created_at, true)}`}
        actions={
          <>
            <StatusBadge status={t.status} />
            <RowActions deleteAction={deleteTicketAction} id={t.id} idField="ticket_id" confirm={`Delete ticket ${t.ticket_number} and all its messages?`} />
          </>
        }
      />
      <div className="flex flex-wrap gap-3 text-sm">
        {t.profiles ? <Link href={`/admin/customers/${t.profiles.id}`} className="text-brand-700">Customer profile →</Link> : null}
        {t.orders ? <Link href={`/admin/orders/${t.orders.id}`} className="text-brand-700">Order {t.orders.order_number} →</Link> : null}
      </div>
      <form action={setTicketStatusAction} className="flex flex-wrap items-center gap-2 text-sm">
        <input type="hidden" name="ticket_id" value={t.id} />
        <select name="status" defaultValue={t.status} className="h-9 rounded-lg border border-line bg-white px-2" aria-label="Status">
          {["open", "awaiting_customer", "awaiting_staff", "resolved", "closed"].map((s) => (
            <option key={s} value={s}>{s.replace("_", " ")}</option>
          ))}
        </select>
        <select name="priority" defaultValue={t.priority} className="h-9 rounded-lg border border-line bg-white px-2" aria-label="Priority">
          {["low", "normal", "high", "urgent"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button className="h-9 rounded-lg border border-line bg-white px-3 font-semibold hover:bg-brand-50">Update</button>
      </form>
      <Card className="p-4">
        <p className="text-xs font-semibold text-muted">Customer · {formatDate(t.created_at, true)}</p>
        <p className="mt-2 whitespace-pre-wrap text-sm">{t.description}</p>
      </Card>
      {msgs.map((m) => (
        <Card key={m.id} className={`p-4 ${m.is_staff ? "ml-8 border-brand-100 bg-brand-50" : ""}`}>
          <p className="text-xs font-semibold text-muted">{m.is_staff ? "Staff" : "Customer"} · {formatDate(m.created_at, true)}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{m.body}</p>
        </Card>
      ))}
      <Card className="p-5">
        <AdminForm action={staffReplyAction} submitLabel="Send reply (emails the customer)" resetOnSuccess>
          <input type="hidden" name="ticket_id" value={t.id} />
          <Textarea name="body" rows={5} required aria-label="Reply" />
        </AdminForm>
      </Card>
    </div>
  );
}
