import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, Card, PageHeader } from "@/components/ui/misc";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { deleteFaqAction, saveFaqAction, savePageAction, saveSectionAction } from "@/actions/admin/content";
import { deletePageAction, deleteSectionAction } from "@/actions/admin/manage";
import { RowActions } from "@/components/admin/row-actions";

export const dynamic = "force-dynamic";

export default async function AdminContent() {
  const db = createAdminClient();
  const [{ data: sections }, { data: faqs }, { data: pages }] = await Promise.all([
    db.from("homepage_sections").select("*").order("sort_order"),
    db.from("faqs").select("*").order("sort_order"),
    db.from("pages").select("*").order("slug"),
  ]);
  return (
    <div className="space-y-10">
      <section>
        <PageHeader title="Homepage sections" description="Banner, hero, product rows, membership offer, features, reviews, FAQ and newsletter blocks. Content is JSON so each section type keeps its own options." />
        <ul className="space-y-3">
          {(sections ?? []).map((s) => (
            <li key={s.id}>
              <details className="rounded-xl border border-line bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="font-semibold">
                    {s.title || s.key} <span className="text-xs font-normal text-muted">({s.type})</span>
                  </span>
                  <span className="flex gap-2">
                    <Badge>#{s.sort_order}</Badge>
                    {s.is_active ? <Badge tone="success">visible</Badge> : <Badge>hidden</Badge>}
                    <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold">Edit ▾</span>
                    <RowActions deleteAction={deleteSectionAction} id={s.id} confirm={`Delete the “${s.title || s.key}” homepage section? Tip: untick “Visible” to hide it without deleting.`} />
                  </span>
                </summary>
                <div className="border-t border-line p-4">
                  <AdminForm action={saveSectionAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <div className="grid gap-3 md:grid-cols-3">
                      <Field label="Title" name="title">
                        <Input id={`t-${s.id}`} name="title" defaultValue={s.title ?? ""} />
                      </Field>
                      <Field label="Subtitle" name="subtitle">
                        <Input id={`s-${s.id}`} name="subtitle" defaultValue={s.subtitle ?? ""} />
                      </Field>
                      <Field label="Sort order" name="sort_order">
                        <Input id={`o-${s.id}`} name="sort_order" type="number" defaultValue={s.sort_order} />
                      </Field>
                    </div>
                    <Field label="Content (JSON)" name="content">
                      <Textarea id={`c-${s.id}`} name="content" rows={6} className="font-mono text-xs" defaultValue={JSON.stringify(s.content, null, 2)} />
                    </Field>
                    <Checkbox name="is_active" label="Visible" defaultChecked={s.is_active} />
                  </AdminForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <PageHeader title="FAQ" />
        <Card className="mb-4 p-5">
          <AdminForm action={saveFaqAction} submitLabel="Add FAQ" resetOnSuccess>
            <div className="grid gap-3 md:grid-cols-[1fr_120px]">
              <Field label="Question" name="question">
                <Input id="new-q" name="question" required />
              </Field>
              <Field label="Sort" name="sort_order">
                <Input id="new-s" name="sort_order" type="number" defaultValue={(faqs?.length ?? 0) + 1} />
              </Field>
            </div>
            <Field label="Answer" name="answer">
              <Textarea id="new-a" name="answer" rows={3} required />
            </Field>
            <Checkbox name="is_active" label="Visible" defaultChecked />
          </AdminForm>
        </Card>
        <ul className="space-y-3">
          {(faqs ?? []).map((f) => (
            <li key={f.id}>
              <details className="rounded-xl border border-line bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-medium [&::-webkit-details-marker]:hidden">
                  <span>
                    {f.question} {!f.is_active ? <Badge>hidden</Badge> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold">Edit ▾</span>
                    <RowActions deleteAction={deleteFaqAction} id={f.id} confirm="Delete this FAQ?" />
                  </span>
                </summary>
                <div className="border-t border-line p-4">
                  <AdminForm action={saveFaqAction}>
                    <input type="hidden" name="id" value={f.id} />
                    <Field label="Question" name="question">
                      <Input id={`q-${f.id}`} name="question" defaultValue={f.question} required />
                    </Field>
                    <Field label="Answer" name="answer">
                      <Textarea id={`a-${f.id}`} name="answer" rows={3} defaultValue={f.answer} required />
                    </Field>
                    <Field label="Sort" name="sort_order">
                      <Input id={`so-${f.id}`} name="sort_order" type="number" defaultValue={f.sort_order} />
                    </Field>
                    <Checkbox name="is_active" label="Visible" defaultChecked={f.is_active} />
                  </AdminForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <PageHeader title="Pages" description="About, Contact, Terms, Privacy, Refund and Download policies. Footer & social links live in Settings." />
        <ul className="space-y-3">
          {[...(pages ?? []), null].map((pg) => (
            <li key={pg?.id ?? "new"}>
              <details className="rounded-xl border border-line bg-white" open={!pg ? false : undefined}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-medium [&::-webkit-details-marker]:hidden">
                  <span>{pg ? `${pg.title} (/pages/${pg.slug})` : "+ New page"}</span>
                  {pg ? (
                    <span className="flex items-center gap-2">
                      <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold">Edit ▾</span>
                      <RowActions deleteAction={deletePageAction} id={pg.id} confirm={`Delete the page “${pg.title}”? Footer links to it will show “not found”.`} />
                    </span>
                  ) : null}
                </summary>
                <div className="border-t border-line p-4">
                  <AdminForm action={savePageAction}>
                    {pg ? <input type="hidden" name="id" value={pg.id} /> : null}
                    <div className="grid gap-3 md:grid-cols-2">
                      <Field label="Title" name="title">
                        <Input id={`pt-${pg?.id ?? "n"}`} name="title" defaultValue={pg?.title} required />
                      </Field>
                      <Field label="Slug" name="slug">
                        <Input id={`ps-${pg?.id ?? "n"}`} name="slug" defaultValue={pg?.slug} />
                      </Field>
                    </div>
                    <Field label="Content (plain text; blank line = paragraph)" name="content">
                      <Textarea id={`pc-${pg?.id ?? "n"}`} name="content" rows={10} defaultValue={pg?.content} />
                    </Field>
                    <Field label="SEO description" name="seo_description">
                      <Input id={`pd-${pg?.id ?? "n"}`} name="seo_description" defaultValue={pg?.seo_description ?? ""} />
                    </Field>
                    <Checkbox name="is_published" label="Published" defaultChecked={pg ? pg.is_published : true} />
                  </AdminForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
