import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Alert, Badge, Card, PageHeader, Table } from "@/components/ui/misc";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { RowActions } from "@/components/admin/row-actions";
import { Pencil } from "lucide-react";
import { deleteCouponAction, saveCouponAction } from "@/actions/admin/catalog-extras";
import { formatDate, formatMoney } from "@/lib/utils";
import type { Tables } from "@/types/database";

export const dynamic = "force-dynamic";

function toLocal(v: string | null) {
  return v ? new Date(v).toISOString().slice(0, 16) : "";
}

function CouponFields({ c, products, categories }: { c?: Tables<"coupons">; products: { id: string; title: string }[]; categories: { id: string; name: string }[] }) {
  const k = c?.id ?? "new";
  return (
    <div className="grid gap-3 md:grid-cols-4">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <Field label="Code" name="code">
        <Input id={`code-${k}`} name="code" required defaultValue={c?.code} className="uppercase" />
      </Field>
      <Field label="Type" name="type">
        <Select id={`type-${k}`} name="type" defaultValue={c?.type ?? "percentage"}>
          <option value="percentage">Percentage</option>
          <option value="fixed">Fixed amount (৳)</option>
        </Select>
      </Field>
      <Field label="Value" name="value">
        <Input id={`value-${k}`} name="value" type="number" step="0.01" min="0.01" required defaultValue={c?.value} />
      </Field>
      <Field label="Applies to" name="scope">
        <Select id={`scope-${k}`} name="scope" defaultValue={c?.scope ?? "all"}>
          <option value="all">All products</option>
          <option value="product">Specific products</option>
          <option value="category">Specific categories</option>
          <option value="membership">Membership plans</option>
        </Select>
      </Field>
      <Field label="Minimum purchase (৳)" name="min_purchase">
        <Input id={`min-${k}`} name="min_purchase" type="number" min={0} defaultValue={c?.min_purchase ?? 0} />
      </Field>
      <Field label="Max discount (৳)" name="max_discount">
        <Input id={`max-${k}`} name="max_discount" type="number" min={0} defaultValue={c?.max_discount ?? ""} />
      </Field>
      <Field label="Total usage limit" name="usage_limit">
        <Input id={`ul-${k}`} name="usage_limit" type="number" min={1} defaultValue={c?.usage_limit ?? ""} />
      </Field>
      <Field label="Per-customer limit" name="usage_limit_per_user">
        <Input id={`upl-${k}`} name="usage_limit_per_user" type="number" min={1} defaultValue={c?.usage_limit_per_user ?? ""} />
      </Field>
      <Field label="Starts" name="starts_at">
        <Input id={`st-${k}`} name="starts_at" type="datetime-local" defaultValue={toLocal(c?.starts_at ?? null)} />
      </Field>
      <Field label="Expires" name="expires_at">
        <Input id={`ex-${k}`} name="expires_at" type="datetime-local" defaultValue={toLocal(c?.expires_at ?? null)} />
      </Field>
      <Field label="Description" name="description" className="md:col-span-2">
        <Input id={`d-${k}`} name="description" defaultValue={c?.description ?? ""} />
      </Field>
      <Field label="Products (for product scope)" name="product_ids" className="md:col-span-2">
        <select id={`p-${k}`} name="product_ids" multiple defaultValue={c?.product_ids ?? []} className="h-28 w-full rounded-lg border border-line p-1 text-sm">
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Categories (for category scope)" name="category_ids" className="md:col-span-2">
        <select id={`c-${k}`} name="category_ids" multiple defaultValue={c?.category_ids ?? []} className="h-28 w-full rounded-lg border border-line p-1 text-sm">
          {categories.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex gap-5 md:col-span-4">
        <Checkbox name="first_order_only" label="First order only" defaultChecked={c?.first_order_only} />
        <Checkbox name="is_active" label="Active" defaultChecked={c ? c.is_active : true} />
      </div>
    </div>
  );
}

export default async function AdminCoupons({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { created } = await searchParams;
  const db = createAdminClient();
  const [{ data: coupons }, { data: products }, { data: categories }] = await Promise.all([
    db.from("coupons").select("*").order("created_at", { ascending: false }),
    db.from("products").select("id, title").neq("status", "archived").order("title"),
    db.from("categories").select("id, name").order("sort_order"),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Coupons" description="Coupons are validated server-side against the cart on every checkout." />
      {created ? <Alert tone="success">Coupon created.</Alert> : null}
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">New coupon</h2>
        <AdminForm action={saveCouponAction} submitLabel="Create coupon">
          <CouponFields products={products ?? []} categories={categories ?? []} />
        </AdminForm>
      </Card>
      <Table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Discount</th>
            <th>Scope</th>
            <th>Used</th>
            <th>Expires</th>
            <th>Status</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(coupons ?? []).map((c) => (
            <tr key={c.id}>
              <td className="font-mono font-semibold">{c.code}</td>
              <td>{c.type === "percentage" ? `${c.value}%` : formatMoney(Number(c.value))}{c.max_discount ? ` (max ${formatMoney(Number(c.max_discount))})` : ""}</td>
              <td>{c.scope}{c.first_order_only ? " · first order" : ""}</td>
              <td>
                {c.used_count}
                {c.usage_limit ? ` / ${c.usage_limit}` : ""}
              </td>
              <td>{c.expires_at ? formatDate(c.expires_at) : "—"}</td>
              <td>{c.is_active ? <Badge tone="success">active</Badge> : <Badge>inactive</Badge>}</td>
              <td className="whitespace-nowrap">
                <div className="flex items-start justify-end gap-1.5">
                  <details className="group">
                    <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold hover:bg-brand-50 [&::-webkit-details-marker]:hidden">
                      <Pencil className="size-3.5" aria-hidden /> Edit
                    </summary>
                    <div className="mt-2 w-[min(90vw,900px)] rounded-lg border border-line bg-white p-4 shadow-[var(--shadow-card-hover)]">
                      <AdminForm action={saveCouponAction}>
                        <CouponFields c={c} products={products ?? []} categories={categories ?? []} />
                      </AdminForm>
                    </div>
                  </details>
                  <RowActions deleteAction={deleteCouponAction} id={c.id} confirm={`Delete coupon ${c.code}? Coupons that were already used are deactivated instead.`} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
