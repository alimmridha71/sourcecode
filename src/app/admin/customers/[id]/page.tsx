import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";
import { AdminForm } from "@/components/admin/simple-forms";
import { Card, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { Field, Input, Select } from "@/components/ui/form";
import { grantEntitlementAction, grantMembershipAction, resetDownloadsAction, setCustomerStatusAction, setEntitlementStatusAction, setRoleAction } from "@/actions/admin/customers";
import { deleteCustomerAction, updateCustomerProfileAction } from "@/actions/admin/manage";
import { RowActions } from "@/components/admin/row-actions";
import { formatDate, formatMoney, type Currency } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireAdmin();
  const db = createAdminClient();
  const [{ data: c }, { data: orders }, { data: ents }, { data: mems }, { data: dls }, { data: tickets }, { data: products }, { data: plans }] = await Promise.all([
    db.from("profiles").select("*, user_roles!user_roles_user_id_fkey(role)").eq("id", id).maybeSingle(),
    db.from("orders").select("id, order_number, total, currency, status, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(50),
    db.from("entitlements").select("id, source, status, downloads_used, download_limit, expires_at, created_at, products(title)").eq("user_id", id).order("created_at", { ascending: false }),
    db.from("memberships").select("id, status, started_at, expires_at, membership_plans(name)").eq("user_id", id).order("created_at", { ascending: false }),
    db.from("download_logs").select("id, created_at, access_type, ip, products(title)").eq("user_id", id).order("created_at", { ascending: false }).limit(30),
    db.from("support_tickets").select("id, ticket_number, subject, status, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20),
    db.from("products").select("id, title").neq("status", "archived").order("title").limit(500),
    db.from("membership_plans").select("id, name").order("sort_order"),
  ]);
  if (!c) notFound();
  const role = c.user_roles?.role ?? "customer";
  const canDelete = me.id !== c.id && (role === "customer" || me.role === "super_admin");

  return (
    <div className="space-y-6">
      <PageHeader title={c.full_name || c.email} description={`${c.email} · joined ${formatDate(c.created_at)} · role ${role}`} actions={
          <>
            <StatusBadge status={c.status} />
            {canDelete ? (
              <RowActions
                deleteAction={deleteCustomerAction}
                id={c.id}
                idField="user_id"
                deleteLabel="Delete account"
                confirm={`Permanently delete ${c.email}? Their downloads, licenses and tickets are removed; orders and invoices are kept. This cannot be undone.`}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Account</h2>
          <AdminForm action={updateCustomerProfileAction} submitLabel="Save details" submitVariant="outline">
            <input type="hidden" name="user_id" value={c.id} />
            <Field label="Full name" name="full_name">
              <Input id="cust-name" name="full_name" defaultValue={c.full_name ?? ""} required />
            </Field>
            <Field label="Phone" name="phone">
              <Input id="cust-phone" name="phone" type="tel" defaultValue={c.phone ?? ""} />
            </Field>
          </AdminForm>
          <div className="my-4 border-t border-line" />
          <p className="text-sm text-muted">Phone: {c.phone ?? "—"}</p>
          {c.suspended_reason ? <p className="mt-1 text-sm text-danger">Suspended: {c.suspended_reason}</p> : null}
          {c.deletion_requested_at ? <p className="mt-1 text-sm text-danger">Deletion requested {formatDate(c.deletion_requested_at)}</p> : null}
          <div className="mt-4">
            <AdminForm action={setCustomerStatusAction} submitLabel={c.status === "active" ? "Suspend account" : "Restore account"} submitVariant={c.status === "active" ? "danger" : "outline"}>
              <input type="hidden" name="user_id" value={c.id} />
              <input type="hidden" name="suspend" value={c.status === "active" ? "1" : "0"} />
              {c.status === "active" ? (
                <Field label="Reason" name="reason">
                  <Input id="reason" name="reason" />
                </Field>
              ) : null}
            </AdminForm>
          </div>
          {me.role === "super_admin" && me.id !== c.id ? (
            <div className="mt-5 border-t border-line pt-4">
              <AdminForm action={setRoleAction} submitLabel="Update role" submitVariant="outline">
                <input type="hidden" name="user_id" value={c.id} />
                <Field label="Role (super admin only)" name="role">
                  <Select id="role" name="role" defaultValue={role}>
                    <option value="customer">Customer</option>
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </Select>
                </Field>
              </AdminForm>
            </div>
          ) : null}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Grant product access</h2>
          <AdminForm action={grantEntitlementAction} submitLabel="Grant access">
            <input type="hidden" name="user_id" value={c.id} />
            <Field label="Product" name="product_id">
              <Select id="product_id" name="product_id" required>
                {(products ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Download limit (optional)" name="download_limit">
              <Input id="download_limit" name="download_limit" type="number" min={1} />
            </Field>
          </AdminForm>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Grant membership</h2>
          <AdminForm action={grantMembershipAction} submitLabel="Grant membership">
            <input type="hidden" name="user_id" value={c.id} />
            <Field label="Plan" name="plan_id">
              <Select id="plan_id" name="plan_id" required>
                {(plans ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          </AdminForm>
          <ul className="mt-4 space-y-1 text-sm">
            {(mems ?? []).map((m) => (
              <li key={m.id} className="flex justify-between">
                <span>{m.membership_plans?.name}</span>
                <span className="text-xs">
                  <StatusBadge status={m.status} /> {m.expires_at ? formatDate(m.expires_at) : "lifetime"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Entitlements</h2>
        <Table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Source</th>
              <th>Downloads</th>
              <th>Expires</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(ents ?? []).map((e) => (
              <tr key={e.id}>
                <td>{e.products?.title}</td>
                <td>{e.source}</td>
                <td>
                  {e.downloads_used}
                  {e.download_limit ? ` / ${e.download_limit}` : ""}
                </td>
                <td>{e.expires_at ? formatDate(e.expires_at) : "—"}</td>
                <td>
                  <StatusBadge status={e.status} />
                </td>
                <td className="whitespace-nowrap text-right">
                  <form action={setEntitlementStatusAction} className="inline">
                    <input type="hidden" name="entitlement_id" value={e.id} />
                    <input type="hidden" name="revoke" value={e.status === "active" ? "1" : "0"} />
                    <button className="text-xs font-semibold text-brand-700">{e.status === "active" ? "Revoke" : "Restore"}</button>
                  </form>
                  <form action={resetDownloadsAction} className="ml-3 inline">
                    <input type="hidden" name="entitlement_id" value={e.id} />
                    <button className="text-xs font-semibold text-brand-700">Reset count</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Orders</h2>
          <ul className="space-y-1 text-sm">
            {(orders ?? []).map((o) => (
              <li key={o.id} className="flex justify-between gap-2">
                <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs text-brand-700">{o.order_number}</Link>
                <span>{formatMoney(Number(o.total), o.currency as Currency)}</span>
                <StatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Recent downloads</h2>
          <ul className="space-y-1 text-xs">
            {(dls ?? []).map((d) => (
              <li key={d.id}>
                {formatDate(d.created_at, true)} · {d.products?.title} · {d.access_type} · {d.ip}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Support history</h2>
          <ul className="space-y-1 text-sm">
            {(tickets ?? []).map((t) => (
              <li key={t.id} className="flex justify-between gap-2">
                <Link href={`/admin/support/${t.id}`} className="line-clamp-1 text-brand-700">{t.subject}</Link>
                <StatusBadge status={t.status} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
