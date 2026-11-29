import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, Card, PageHeader, Pagination, StatusBadge, Table } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/form";
import { buttonVariants } from "@/components/ui/button";
import { extendMembershipAction, setMembershipStatusAction } from "@/actions/admin/customers";
import { deletePlanAction } from "@/actions/admin/manage";
import { RowActions } from "@/components/admin/row-actions";
import { formatDate, formatMoney } from "@/lib/utils";

export const dynamic = "force-dynamic";
const PER = 30;

export default async function AdminMemberships({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  let mq = db.from("memberships").select("*, membership_plans(name), profiles(id, email, full_name), membership_history(action, created_at, note)", { count: "exact" });
  if (sp.status) mq = mq.eq("status", sp.status as "active");
  const [{ data: plans }, { data: members, count }] = await Promise.all([
    db.from("membership_plans").select("*, membership_products(product_id)").order("sort_order"),
    mq.order("created_at", { ascending: false }).range((page - 1) * PER, page * PER - 1),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Memberships" actions={<Link href="/admin/memberships/plans/new" className={buttonVariants()}>New plan</Link>} />
      <ul className="grid gap-4 md:grid-cols-3">
        {(plans ?? []).map((p) => (
          <li key={p.id}>
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{p.name}</h2>
                {p.is_active ? <Badge tone="success">active</Badge> : <Badge>inactive</Badge>}
              </div>
              <p className="mt-1 text-2xl font-bold">{formatMoney(Number(p.sale_price ?? p.price))}</p>
              <p className="text-xs text-muted">
                {p.interval} · {p.all_eligible_products ? "all eligible products" : `${p.membership_products.length} products`} · {p.daily_download_limit ?? "∞"}/day · {p.store_discount_percent}% store discount
              </p>
              <div className="mt-3 flex justify-start">
                <RowActions editHref={`/admin/memberships/plans/${p.id}`} deleteAction={deletePlanAction} id={p.id} confirm={`Delete plan “${p.name}”? If anyone has bought it, it is hidden instead so their access keeps working.`} />
              </div>
            </Card>
          </li>
        ))}
      </ul>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Members ({count ?? 0})</h2>
          <form className="flex gap-2">
            <select name="status" defaultValue={sp.status ?? ""} className="h-9 rounded-lg border border-line bg-white px-2 text-sm">
              <option value="">All</option>
              {["active", "expired", "cancelled", "revoked"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button className={buttonVariants({ variant: "outline", size: "sm" })}>Filter</button>
          </form>
        </div>
        <Table>
          <thead>
            <tr>
              <th>Member</th>
              <th>Plan</th>
              <th>Started</th>
              <th>Expires</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {(members ?? []).map((m) => (
              <tr key={m.id}>
                <td>
                  {m.profiles ? (
                    <Link href={`/admin/customers/${m.profiles.id}`} className="font-medium hover:text-brand-700">
                      {m.profiles.full_name || m.profiles.email}
                    </Link>
                  ) : null}
                  <div className="text-xs text-muted">{m.profiles?.email}</div>
                </td>
                <td>{m.membership_plans?.name}</td>
                <td>{formatDate(m.started_at)}</td>
                <td>{m.expires_at ? formatDate(m.expires_at) : "Lifetime"}</td>
                <td>
                  <StatusBadge status={m.status} />
                </td>
                <td>
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-brand-700">Manage</summary>
                    <div className="mt-2 w-64 space-y-3">
                      {m.expires_at ? (
                        <AdminForm action={extendMembershipAction} submitLabel="Extend" submitVariant="outline" className="flex items-end gap-2">
                          <input type="hidden" name="membership_id" value={m.id} />
                          <Input name="days" type="number" min={1} max={3650} placeholder="Days" aria-label="Days to extend" className="h-8 w-24" required />
                        </AdminForm>
                      ) : null}
                      <AdminForm action={setMembershipStatusAction} submitLabel="Apply" submitVariant="outline" className="space-y-2">
                        <input type="hidden" name="membership_id" value={m.id} />
                        <Select name="action" aria-label="Action" className="h-8">
                          <option value="cancel">Cancel</option>
                          <option value="revoke">Revoke (policy violation)</option>
                          <option value="restore">Restore</option>
                        </Select>
                        <Input name="reason" placeholder="Reason" aria-label="Reason" className="h-8" />
                      </AdminForm>
                      {m.membership_history.length ? (
                        <ul className="text-[11px] text-muted">
                          {m.membership_history.slice(-5).map((h, i) => (
                            <li key={i}>
                              {formatDate(h.created_at)} · {h.action} {h.note ? `· ${h.note}` : ""}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={(n) => `/admin/memberships?page=${n}${sp.status ? `&status=${sp.status}` : ""}`} />
      </section>
    </div>
  );
}
