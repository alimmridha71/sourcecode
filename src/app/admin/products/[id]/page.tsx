import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { imageStorageAvailable, storageMode } from "@/lib/cloudflare/r2";
import { ProductForm } from "@/components/admin/product-form";
import { FileUploader } from "@/components/admin/file-uploader";
import { AdminForm } from "@/components/admin/simple-forms";
import { Alert, Badge, Card, PageHeader, StatusBadge, Table } from "@/components/ui/misc";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { ConfirmSubmit } from "@/components/ui/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { addImageUrlAction, createVersionAction, deleteImageAction, deleteProductAction, setCurrentVersionAction, setProductStatusAction, toggleFileActiveAction } from "@/actions/admin/products";
import { IMAGE_EXTENSIONS, SOURCE_FILE_EXTENSIONS } from "@/lib/cloudflare/files";
import { formatBytes, formatDate } from "@/lib/utils";
import { deleteFileAction, deleteVersionAction } from "@/actions/admin/manage";
import { RowActions } from "@/components/admin/row-actions";

export const dynamic = "force-dynamic";

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { created } = await searchParams;
  const db = createAdminClient();
  const [{ data: p }, { data: categories }, { data: files }, { count: downloads }] = await Promise.all([
    db.from("products").select("*, product_images(*), product_versions(*), product_tags(tags(name))").eq("id", id).maybeSingle(),
    db.from("categories").select("id, name, parent_id").order("sort_order"),
    db.from("product_files").select("*, product_versions(version)").eq("product_id", id).order("created_at", { ascending: false }),
    db.from("download_logs").select("id", { count: "exact", head: true }).eq("product_id", id),
  ]);
  if (!p) notFound();
  const sourceUploads = storageMode() !== null;
  const imageUploads = imageStorageAvailable();
  const versions = [...p.product_versions].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
  const tags = p.product_tags.map((t) => t.tags?.name).filter(Boolean) as string[];

  return (
    <div className="space-y-6">
      <PageHeader
        title={p.title}
        description={`${p.sales_count} sales · ${downloads ?? 0} downloads · updated ${formatDate(p.updated_at)}`}
        actions={
          <>
            <StatusBadge status={p.status} />
            {p.status === "published" ? (
              <Link href={`/products/${p.slug}`} className={buttonVariants({ variant: "outline", size: "sm" })} target="_blank">
                View
              </Link>
            ) : null}
            {(["published", "draft", "archived"] as const)
              .filter((s) => s !== p.status)
              .map((s) => (
                <form key={s} action={setProductStatusAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="status" value={s} />
                  <button className={buttonVariants({ variant: "outline", size: "sm" })}>{s === "published" ? "Publish" : s === "draft" ? "Unpublish" : "Archive"}</button>
                </form>
              ))}
            <form action={deleteProductAction}>
              <input type="hidden" name="id" value={p.id} />
              <ConfirmSubmit message="Delete this product? Products with sales are archived instead." variant="danger" size="sm">
                Delete
              </ConfirmSubmit>
            </form>
          </>
        }
      />
      {created ? <Alert tone="success">Product created. Now upload its files below.</Alert> : null}

      <Card className="p-5">
        <h2 className="mb-1 font-semibold">Source files (private R2 bucket)</h2>
        <p className="mb-4 text-sm text-muted">Allowed: {SOURCE_FILE_EXTENSIONS.join(", ")}. Files are never publicly accessible; customers receive short-lived signed links after entitlement checks.</p>
        <FileUploader productId={p.id} kind="source" versions={versions} accept={SOURCE_FILE_EXTENSIONS.map((e) => `.${e}`).join(",")} enabled={sourceUploads} />
        {files?.length ? (
          <Table className="mt-4">
            <thead>
              <tr>
                <th>File</th>
                <th>Version</th>
                <th>Size</th>
                <th>Uploaded</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id}>
                  <td className="font-mono text-xs">{f.file_name}</td>
                  <td>{f.product_versions?.version ? `v${f.product_versions.version}` : "—"}</td>
                  <td>{formatBytes(f.file_size)}</td>
                  <td>{formatDate(f.created_at, true)}</td>
                  <td>{f.is_active ? <Badge tone="success">active</Badge> : <Badge>inactive</Badge>}</td>
                  <td className="whitespace-nowrap text-right">
                    <form action={toggleFileActiveAction} className="inline">
                      <input type="hidden" name="file_id" value={f.id} />
                      <input type="hidden" name="active" value={f.is_active ? "0" : "1"} />
                      <button className="text-xs font-semibold text-brand-700">{f.is_active ? "Deactivate" : "Activate"}</button>
                    </form>
                    <form action="/api/downloads" method="post" className="ml-3 inline">
                      <input type="hidden" name="productId" value={p.id} />
                      <input type="hidden" name="versionId" value={f.version_id ?? ""} />
                      <input type="hidden" name="asAdmin" value="1" />
                      <button className="text-xs font-semibold text-brand-700">Test download</button>
                    </form>
                    <span className="ml-3 inline-block align-middle">
                      <RowActions deleteAction={deleteFileAction} id={f.id} idField="file_id" confirm={`Delete ${f.file_name} from storage? Customers can no longer download this file.`} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="mt-4 text-sm text-warning">No files uploaded yet — buyers will see “no downloadable file”.</p>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Versions &amp; changelog</h2>
          <ul className="mb-4 space-y-2 text-sm">
            {versions.map((v) => (
              <li key={v.id} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3">
                <div>
                  <p className="font-semibold">
                    v{v.version} {v.is_current ? <Badge tone="brand">current</Badge> : null}
                  </p>
                  <p className="whitespace-pre-wrap text-muted">{v.changelog}</p>
                  <p className="text-xs text-muted">{formatDate(v.created_at)}</p>
                </div>
                {!v.is_current ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <form action={setCurrentVersionAction}>
                      <input type="hidden" name="product_id" value={p.id} />
                      <input type="hidden" name="version_id" value={v.id} />
                      <button className="text-xs font-semibold text-brand-700">Make current</button>
                    </form>
                    <RowActions deleteAction={deleteVersionAction} id={v.id} idField="version_id" confirm={`Delete version ${v.version}? Its files stay but are no longer tied to a version.`} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <AdminForm action={createVersionAction} submitLabel="Add version" resetOnSuccess>
            <input type="hidden" name="product_id" value={p.id} />
            <Field label="New version" name="version">
              <Input id="version" name="version" placeholder="2.0.0" required />
            </Field>
            <Field label="Changelog" name="changelog">
              <Textarea id="changelog" name="changelog" rows={3} />
            </Field>
            <Checkbox name="make_current" label="Make this the current version" defaultChecked />
          </AdminForm>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Gallery &amp; thumbnail</h2>
          <FileUploader productId={p.id} kind="image" accept={IMAGE_EXTENSIONS.map((e) => `.${e}`).join(",")} enabled={imageUploads} disabledReason="Image uploads need file storage to be configured. You can still add image URLs below." />
          <ul className="my-4 grid grid-cols-3 gap-2">
            {p.product_images.map((img) => (
              <li key={img.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.alt ?? ""} className="aspect-video w-full rounded-lg object-cover" />
                <form action={deleteImageAction} className="absolute right-1 top-1">
                  <input type="hidden" name="image_id" value={img.id} />
                  <button className="rounded bg-white/90 px-1.5 text-xs font-semibold text-danger">✕</button>
                </form>
              </li>
            ))}
          </ul>
          <AdminForm action={addImageUrlAction} submitLabel="Add image URL" resetOnSuccess>
            <input type="hidden" name="product_id" value={p.id} />
            <Field label="Image URL" name="url">
              <Input id="url" name="url" required placeholder="https://…" />
            </Field>
          </AdminForm>
        </Card>
      </div>

      <ProductForm product={{ ...p, tags }} categories={categories ?? []} />
    </div>
  );
}
