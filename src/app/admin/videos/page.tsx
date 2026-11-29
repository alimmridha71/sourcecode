import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { RowActions } from "@/components/admin/row-actions";
import { Badge, Card, PageHeader } from "@/components/ui/misc";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { deleteVideoAction, saveVideoAction } from "@/actions/admin/manage";
import { youtubeThumb } from "@/lib/youtube";
import type { Tables } from "@/types/database";

export const dynamic = "force-dynamic";

function VideoFields({ v, products }: { v?: Tables<"video_reviews">; products: { id: string; title: string }[] }) {
  const k = v?.id ?? "new";
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {v ? <input type="hidden" name="id" value={v.id} /> : null}
      <Field label="YouTube link" name="youtube_url">
        <Input id={`yt-${k}`} name="youtube_url" required defaultValue={v ? `https://www.youtube.com/watch?v=${v.youtube_id}` : ""} placeholder="https://www.youtube.com/watch?v=…" />
      </Field>
      <Field label="Title" name="title">
        <Input id={`t-${k}`} name="title" required defaultValue={v?.title} />
      </Field>
      <Field label="Type" name="kind">
        <Select id={`k-${k}`} name="kind" defaultValue={v?.kind ?? "review"}>
          <option value="review">Review</option>
          <option value="tutorial">Tutorial</option>
          <option value="setup">Setup guide</option>
        </Select>
      </Field>
      <Field label="Related product (optional)" name="product_id">
        <Select id={`p-${k}`} name="product_id" defaultValue={v?.product_id ?? ""}>
          <option value="">— None —</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Short description" name="description" className="md:col-span-2">
        <Input id={`d-${k}`} name="description" defaultValue={v?.description ?? ""} />
      </Field>
      <Field label="Sort order" name="sort_order">
        <Input id={`s-${k}`} name="sort_order" type="number" defaultValue={v?.sort_order ?? 0} />
      </Field>
      <div className="flex items-end">
        <Checkbox name="is_active" label="Visible on /reviews" defaultChecked={v ? v.is_active : true} />
      </div>
    </div>
  );
}

export default async function AdminVideos() {
  const db = createAdminClient();
  const [{ data: videos }, { data: products }] = await Promise.all([
    db.from("video_reviews").select("*").order("sort_order").order("created_at", { ascending: false }),
    db.from("products").select("id, title").neq("status", "archived").order("title"),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Video reviews & tutorials" description="Shown on the public /reviews page. Paste any YouTube link (watch, youtu.be or shorts)." />
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Add a video</h2>
        <AdminForm action={saveVideoAction} submitLabel="Add video" resetOnSuccess>
          <VideoFields products={products ?? []} />
        </AdminForm>
      </Card>
      <ul className="space-y-3">
        {(videos ?? []).map((v) => (
          <li key={v.id}>
            <details className="rounded-xl border border-line bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={youtubeThumb(v.youtube_id)} alt="" className="h-12 w-20 rounded object-cover" />
                  <span>
                    <span className="block font-semibold">{v.title}</span>
                    <span className="text-xs text-muted">{v.kind}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {v.is_active ? <Badge tone="success">visible</Badge> : <Badge>hidden</Badge>}
                  <span className="inline-flex h-8 items-center rounded-lg border border-line bg-white px-2.5 text-xs font-semibold">Edit ▾</span>
                  <RowActions deleteAction={deleteVideoAction} id={v.id} confirm={`Delete the video “${v.title}”?`} />
                </span>
              </summary>
              <div className="border-t border-line p-4">
                <AdminForm action={saveVideoAction}>
                  <VideoFields v={v} products={products ?? []} />
                </AdminForm>
              </div>
            </details>
          </li>
        ))}
        {!videos?.length ? <li className="text-sm text-muted">No videos yet.</li> : null}
      </ul>
    </div>
  );
}
