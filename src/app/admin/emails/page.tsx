import { createAdminClient } from "@/lib/supabase/admin";
import { integrationStatus } from "@/lib/env";
import { AdminForm } from "@/components/admin/simple-forms";
import { Alert, Card, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { retryEmailsAction } from "@/actions/admin/content";
import { formatDate } from "@/lib/utils";
import { checkEmailSetup } from "@/lib/email/send";

export const dynamic = "force-dynamic";

export default async function AdminEmails() {
  const db = createAdminClient();
  const [{ data: logs }, { count: subs }, { data: runs }, setup] = await Promise.all([
    db.from("email_logs").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("status", "subscribed"),
    db.from("maintenance_runs").select("job, run_key, status, attempts, error, finished_at").order("started_at", { ascending: false }).limit(16),
    integrationStatus().email ? checkEmailSetup().catch(() => null) : Promise.resolve(null),
  ]);
  const failed = (logs ?? []).filter((l) => l.status === "failed").length;
  return (
    <div className="space-y-6">
      <PageHeader title="Emails & newsletter" />
      {!integrationStatus().email ? <Alert tone="warning">Resend is not configured (RESEND_API_KEY / EMAIL_FROM). Emails are logged as “skipped”, not sent.</Alert> : null}
      {setup ? (
        setup.ok ? (
          <Alert tone="success">Sending domain {setup.domain} is verified in Resend.</Alert>
        ) : (
          <Alert tone="warning" title="Email setup needs attention">
            {setup.problems.join(" ")}
          </Alert>
        )
      ) : null}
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
      <Card className="p-5">
        <h2 className="font-semibold">Scheduled maintenance</h2>
        <p className="mt-1 text-sm text-muted">Hourly Cloudflare Cron Trigger. Each job runs once per hour or day; failures retry up to 3 times, then alert the admin.</p>
        {runs?.length ? (
          <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
            {runs.map((r) => (
              <li key={`${r.job}-${r.run_key}`} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{r.job}</span>
                <StatusBadge status={r.status} />
                <span className="text-xs text-muted">{r.run_key}{r.attempts > 1 ? ` · attempt ${r.attempts}` : ""}</span>
                {r.error ? <span className="w-full text-xs text-danger">{r.error}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">No runs recorded yet.</p>
        )}
      </Card>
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
