import { createAdminClient } from "@/lib/supabase/admin";
import { integrationStatus } from "@/lib/env";
import { AdminForm } from "@/components/admin/simple-forms";
import { Alert, Card, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { retryEmailsAction } from "@/actions/admin/content";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminEmails() {
  const db = createAdminClient();
  const [{ data: logs }, { count: subs }] = await Promise.all([
    db.from("email_logs").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("status", "subscribed"),
  ]);
  const failed = (logs ?? []).filter((l) => l.status === "failed").length;
  return (
    <div className="space-y-6">
      <PageHeader title="Emails & newsletter" />
      {!integrationStatus().email ? <Alert tone="warning">Resend is not configured (RESEND_API_KEY / EMAIL_FROM). Emails are logged as “skipped”, not sent.</Alert> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Newsletter</h2>
          <p className="mt-1 text-sm text-muted">{subs ?? 0} active subscribers</p>
          <a href="/api/admin/newsletter-export" className="mt-3 inline-block text-sm font-semibold text-brand-700">Download CSV →</a>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Delivery</h2>
          <p className="mt-1 text-sm text-muted">{failed} failed in the last 100 emails.</p>
          <div className="mt-3">
            <AdminForm action={retryEmailsAction} submitLabel="Retry failed emails" submitVariant="outline">
              <span />
            </AdminForm>
          </div>
        </Card>
      </div>
      <Table>
        <thead>
          <tr>
            <th>Date</th>
            <th>To</th>
            <th>Template</th>
            <th>Subject</th>
            <th>Status</th>
            <th>Attempts</th>
          </tr>
        </thead>
        <tbody>
          {(logs ?? []).map((l) => (
            <tr key={l.id}>
              <td>{formatDate(l.created_at, true)}</td>
              <td>{l.to_email}</td>
              <td className="font-mono text-xs">{l.template}</td>
              <td>{l.subject}</td>
              <td>
                <StatusBadge status={l.status} />
                {l.error ? <div className="max-w-56 text-xs text-danger">{l.error}</div> : null}
              </td>
              <td>{l.attempts}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
