import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";
import { RowActions } from "@/components/admin/row-actions";
import { deleteTicketAction } from "@/actions/admin/manage";

export const dynamic = "force-dynamic";

export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "active" } = await searchParams;
  const db = createAdminClient();
  let q = db.from("support_tickets").select("*, profiles(email, full_name)").order("updated_at", { ascending: false }).limit(200);
  if (status === "active") q = q.in("status", ["open", "awaiting_staff", "awaiting_customer"]);
  else if (status !== "all") q = q.eq("status", status as "open");
  const { data } = await q;
  const prio: Record<string, string> = { urgent: "text-danger font-semibold", high: "text-warning font-semibold", normal: "", low: "text-muted" };
  return (
    <div>
      <PageHeader title="Support tickets" />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {["active", "awaiting_staff", "resolved", "closed", "all"].map((s) => (
          <Link key={s} href={`/admin/support?status=${s}`} className={`rounded-full border px-3 py-1 ${status === s ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white"}`}>
            {s.replace("_", " ")}
          </Link>
        ))}
      </div>
      <Table>
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Customer</th>
            <th>Subject</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Updated</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((t) => (
            <tr key={t.id}>
              <td className="font-mono text-xs">
                <Link href={`/admin/support/${t.id}`} className="font-semibold text-brand-700">{t.ticket_number}</Link>
              </td>
              <td>{t.profiles?.full_name || t.profiles?.email}</td>
              <td>
                <Link href={`/admin/support/${t.id}`} className="hover:text-brand-700">{t.subject}</Link>
              </td>
              <td className={`capitalize ${prio[t.priority]}`}>{t.priority}</td>
              <td><StatusBadge status={t.status} /></td>
              <td>{formatDate(t.updated_at, true)}</td>
              <td>
                <RowActions editHref={`/admin/support/${t.id}`} editLabel="Open" deleteAction={deleteTicketAction} id={t.id} idField="ticket_id" confirm={`Delete ticket ${t.ticket_number} and its messages?`} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
