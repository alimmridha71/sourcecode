import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

export default async function SupportPage() {
  const user = await requireUser("/account/support");
  const supabase = await createClient();
  const { data } = await supabase.from("support_tickets").select("*").eq("user_id", user.id).order("updated_at", { ascending: false });
  return (
    <div>
      <PageHeader title="Support Tickets" actions={<Link href="/account/support/new" className={buttonVariants()}>New ticket</Link>} />
      {data?.length ? (
        <Table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Subject</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {data.map((t) => (
              <tr key={t.id}>
                <td className="font-mono text-xs font-semibold">
                  <Link href={`/account/support/${t.id}`} className="hover:text-brand-700">{t.ticket_number}</Link>
                </td>
                <td>
                  <Link href={`/account/support/${t.id}`} className="hover:text-brand-700">{t.subject}</Link>
                </td>
                <td className="capitalize">{t.priority}</td>
                <td><StatusBadge status={t.status} /></td>
                <td>{formatDate(t.updated_at, true)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <EmptyState title="No tickets" description="Need help with a product or order? Open a ticket and we'll get back to you." action={<Link href="/account/support/new" className={buttonVariants()}>Open a ticket</Link>} />
      )}
    </div>
  );
}
