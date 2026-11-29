import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, Card, PageHeader } from "@/components/ui/misc";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { ConfirmSubmit } from "@/components/ui/submit-button";
import { deleteCategoryAction, moveCategoryAction, saveCategoryAction } from "@/actions/admin/products";
import { RowActions } from "@/components/admin/row-actions";
import type { Tables } from "@/types/database";

export const dynamic = "force-dynamic";

function CategoryFields({ c, all }: { c?: Tables<"categories">; all: Tables<"categories">[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <Field label="Name" name="name">
        <Input id={`name-${c?.id ?? "new"}`} name="name" required defaultValue={c?.name} />
      </Field>
      <Field label="Name (Bangla)" name="name_bn">
        <Input id={`bn-${c?.id ?? "new"}`} name="name_bn" defaultValue={c?.name_bn ?? ""} />
      </Field>
      <Field label="Slug" name="slug">
        <Input id={`slug-${c?.id ?? "new"}`} name="slug" defaultValue={c?.slug} placeholder="auto" />
      </Field>
      <Field label="Parent" name="parent_id">
        <Select id={`parent-${c?.id ?? "new"}`} name="parent_id" defaultValue={c?.parent_id ?? ""}>
          <option value="">— Top level —</option>
          {all
            .filter((x) => !x.parent_id && x.id !== c?.id)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Icon (lucide name)" name="icon">
        <Input id={`icon-${c?.id ?? "new"}`} name="icon" defaultValue={c?.icon ?? ""} placeholder="code" />
      </Field>
      <Field label="Sort order" name="sort_order">
        <Input id={`sort-${c?.id ?? "new"}`} name="sort_order" type="number" min={0} defaultValue={c?.sort_order ?? 0} />
      </Field>
      <Field label="Description" name="description" className="md:col-span-3">
        <Input id={`desc-${c?.id ?? "new"}`} name="description" defaultValue={c?.description ?? ""} />
      </Field>
      <div className="flex gap-5 md:col-span-3">
        <Checkbox name="is_active" label="Active" defaultChecked={c ? c.is_active : true} />
        <Checkbox name="is_featured" label="Featured on homepage" defaultChecked={c?.is_featured} />
      </div>
    </div>
  );
}

export default async function AdminCategories() {
  const db = createAdminClient();
  const [{ data: cats }, { data: counts }] = await Promise.all([db.from("categories").select("*").order("sort_order"), db.from("products").select("category_id")]);
  const all = cats ?? [];
  const countFor = (id: string) => (counts ?? []).filter((p) => p.category_id === id).length;
  const ordered = all.filter((c) => !c.parent_id).flatMap((r) => [r, ...all.filter((c) => c.parent_id === r.id)]);

  return (
    <div className="space-y-6">
      <PageHeader title="Categories" description="Add, edit, reorder and nest categories. Deleting a category keeps its products (uncategorised)." />
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">New category</h2>
        <AdminForm action={saveCategoryAction} submitLabel="Create category" resetOnSuccess>
          <CategoryFields all={all} />
        </AdminForm>
      </Card>
      <ul className="space-y-3">
        {ordered.map((c) => (
          <li key={c.id} className={c.parent_id ? "ml-6" : ""}>
            <details className="rounded-xl border border-line bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                <span className="font-semibold">
                  {c.parent_id ? "↳ " : ""}
                  {c.name} <span className="text-xs font-normal text-muted">/{c.slug}</span>
                </span>
                <span className="flex items-center gap-2">
                  {!c.is_active ? <Badge>hidden</Badge> : null}
                  {c.is_featured ? <Badge tone="brand">featured</Badge> : null}
                  <Badge>{countFor(c.id)} products</Badge>
                  <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold">Edit ▾</span>
                  <RowActions deleteAction={deleteCategoryAction} id={c.id} confirm={`Delete category “${c.name}”? Its products stay, but become uncategorised.`} />
                  <form action={moveCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="up" />
                    <button className="rounded px-1.5 text-sm hover:bg-brand-50" aria-label={`Move ${c.name} up`}>↑</button>
                  </form>
                  <form action={moveCategoryAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="down" />
                    <button className="rounded px-1.5 text-sm hover:bg-brand-50" aria-label={`Move ${c.name} down`}>↓</button>
                  </form>
                </span>
              </summary>
              <div className="border-t border-line p-4">
                <AdminForm action={saveCategoryAction}>
                  <CategoryFields c={c} all={all} />
                </AdminForm>
                <form action={deleteCategoryAction} className="mt-3">
                  <input type="hidden" name="id" value={c.id} />
                  <ConfirmSubmit message={`Delete category “${c.name}”?`} variant="ghost" size="sm" className="text-danger">
                    Delete category
                  </ConfirmSubmit>
                </form>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
