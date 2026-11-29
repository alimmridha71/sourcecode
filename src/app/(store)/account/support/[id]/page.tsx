import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { ReplyForm } from "@/components/dashboard/account-forms";
import { Card, PageHeader, StatusBadge } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUser();
  const supabase = await createClient();
  const { data: t } = await supabase.from("support_tickets").select("*, support_messages(*), orders(order_number)").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!t) notFound();
  const messages = [...t.support_messages].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
  return (
    <div>
      <PageHeader title={t.subject} description={`${t.ticket_number} · opened ${formatDate(t.created_at, true)}${t.orders ? ` · order ${t.orders.order_number}` : ""}`} actions={<StatusBadge status={t.status} />} />
      <ol className="space-y-3">
        <li>
          <Card className="p-4">
            <p className="text-xs font-semibold text-muted">You · {formatDate(t.created_at, true)}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm">{t.description}</p>
          </Card>
        </li>
        {messages.map((m) => (
          <li key={m.id}>
            <Card className={`p-4 ${m.is_staff ? "border-brand-100 bg-brand-50" : ""}`}>
              <p className="text-xs font-semibold text-muted">
                {m.is_staff ? "Support team" : "You"} · {formatDate(m.created_at, true)}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm">{m.body}</p>
            </Card>
          </li>
        ))}
      </ol>
      {t.status !== "closed" ? (
        <Card className="mt-6 p-5">
          <ReplyForm ticketId={t.id} />
        </Card>
      ) : (
        <p className="mt-6 text-sm text-muted">This ticket is closed. Open a new ticket if you need more help.</p>
      )}
    </div>
  );
}
