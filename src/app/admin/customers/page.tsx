import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Pagination, StatusBadge, Table, Badge } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { RowActions } from "@/components/admin/row-actions";
import { deleteCustomerAction } from "@/actions/admin/manage";
import { Alert } from "@/components/ui/misc";

export const dynamic = "force-dynamic";
const PER = 30;

export default async function AdminCustomers({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; deleted?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  let q = db.from("profiles").select("id, email, full_name, phone, status, created_at, deletion_requested_at, user_roles!user_roles_user_id_fkey(role)", { count: "exact" });
  if (sp.q) {
    const t = sp.q.replace(/[%_,()]/g, " ").trim().slice(0, 80);
    q = q.or(`email.ilike.%${t}%,full_name.ilike.%${t}%,phone.ilike.%${t}%`);
  }
  if (sp.status === "suspended" || sp.status === "active") q = q.eq("status", sp.status);
  const { data, count } = await q.order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1);

  return (
    <div>
      <PageHeader title="Customers" description={`${count ?? 0} accounts`} />
      {sp.deleted ? <Alert tone="success" className="mb-4">Account deleted. Its orders and invoices were kept for your records.</Alert> : null}
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Email, name or phone" className="h-10 w-64 rounded-lg border border-line bg-white px-3 text-sm" />
        <select name="status" defaultValue={sp.status ?? ""} className="h-10 rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <button className={buttonVariants({ variant: "outline" })}>Search</button>
      </form>
      <Table>
        <thead>
          <tr>
            <th>Customer</th>
            <th>Phone</th>
            <th>Role</th>
            <th>Status</th>
            <th>Joined</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/admin/customers/${c.id}`} className="font-semibold hover:text-brand-700">
                  {c.full_name || "—"}
                </Link>
                <div className="text-xs text-muted">{c.email}</div>
              </td>
              <td>{c.phone ?? "—"}</td>
              <td>
                <Badge tone={c.user_roles?.role === "customer" ? "neutral" : "brand"}>{c.user_roles?.role ?? "customer"}</Badge>
              </td>
              <td>
                <StatusBadge status={c.status} />
                {c.deletion_requested_at ? <Badge tone="danger" className="ml-1">deletion requested</Badge> : null}
              </td>
              <td>{formatDate(c.created_at)}</td>
              <td>
                <RowActions editHref={`/admin/customers/${c.id}`} deleteAction={deleteCustomerAction} id={c.id} idField="user_id" confirm={`Permanently delete the account ${c.email}? Their downloads, licenses and tickets are removed; orders and invoices are kept. This cannot be undone.`} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={(n) => `/admin/customers?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), page: String(n) })}`} />
    </div>
  );
}
