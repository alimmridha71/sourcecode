import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Pagination, Table } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
const PER = 50;

export default async function AuditLogs({ searchParams }: { searchParams: Promise<{ page?: string; action?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  let q = createAdminClient().from("audit_logs").select("*, profiles(email)", { count: "exact" });
  if (sp.action) q = q.ilike("action", `${sp.action.replace(/[%_]/g, "").slice(0, 60)}%`);
  const { data, count } = await q.order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  return (
    <div>
      <PageHeader title="Audit logs" description="Administrative and security-relevant actions. Logs are append-only from the application." />
      <form className="mb-4">
        <input name="action" defaultValue={sp.action} placeholder="Filter by action prefix, e.g. order." className="h-10 w-72 rounded-lg border border-line bg-white px-3 text-sm" />
      </form>
      <Table>
        <thead>
          <tr>
            <th>When</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Details</th>
            <th>IP</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((l) => (
            <tr key={l.id}>
              <td className="whitespace-nowrap">{formatDate(l.created_at, true)}</td>
              <td>{l.profiles?.email ?? "system"}</td>
              <td className="font-mono text-xs">{l.action}</td>
              <td className="font-mono text-xs">
                {l.entity_type}
                {l.entity_id ? `:${l.entity_id.slice(0, 8)}` : ""}
              </td>
              <td className="max-w-72 truncate font-mono text-[11px] text-muted">{JSON.stringify(l.metadata)}</td>
              <td className="font-mono text-xs">{l.ip}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={(n) => `/admin/audit-logs?page=${n}${sp.action ? `&action=${encodeURIComponent(sp.action)}` : ""}`} />
    </div>
  );
}
