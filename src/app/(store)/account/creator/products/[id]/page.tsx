import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileArchive } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategories } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { imageStorageAvailable, storageMode } from "@/lib/cloudflare/r2";
import { CreatorProductForm } from "@/components/creator/creator-product-form";
import { CreatorFileUploader } from "@/components/creator/creator-file-uploader";
import { Alert, Badge } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Edit Digital Product" };

export default async function EditCreatorProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, sp, user, categories, settings] = await Promise.all([
    params,
    searchParams,
    requireUser("/account/creator/products"),
    getCategories(),
    getSettings(),
  ]);

  const db = createAdminClient();
  const [{ data: product }, { data: files }] = await Promise.all([
    db.from("products").select("*").eq("id", id).eq("created_by", user.id).maybeSingle(),
    db.from("product_files").select("id, file_name, file_size, is_active, created_at").eq("product_id", id).order("created_at", { ascending: false }),
  ]);

  if (!product) notFound();

  const feeRate = Number(user.profile.commission_rate_override ?? settings.creator.platform_fee_percent);
  const canUploadSource = Boolean(storageMode());
  const canUploadImage = Boolean(imageStorageAvailable());

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/creator/products" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden /> Back to My Products
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-ink">{product.title}</h1>
          <Badge tone={product.status === "published" ? "success" : product.status === "pending_review" ? "warning" : "neutral"}>
            {product.status.replace("_", " ")}
          </Badge>
        </div>
      </div>

      {sp.created ? (
        <Alert tone="success">
          Product created! Now upload your digital product file (.zip / .pdf) below so buyers can download it after purchase.
        </Alert>
      ) : null}

      {/* File Uploader Section */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <FileArchive className="size-5 text-brand-600" aria-hidden /> Digital Product File
          </h2>
          <CreatorFileUploader productId={product.id} kind="source" accept=".zip,.rar,.7z,.tar,.gz,.pdf" enabled={canUploadSource} />
          {files && files.length > 0 ? (
            <div className="divide-y divide-line rounded-xl border border-line text-xs">
              {files.map((f) => (
                <div key={f.id} className="flex items-center justify-between px-3 py-2">
                  <span className="truncate font-medium text-ink">{f.file_name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-muted">{(f.file_size / 1024 / 1024).toFixed(2)} MB · {formatDate(f.created_at)}</span>
                    <Badge tone={f.is_active ? "success" : "neutral"}>{f.is_active ? "Active" : "Old"}</Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted">No downloadable file uploaded yet.</p>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
          <h2 className="text-lg font-bold text-ink">Product Thumbnail / Gallery</h2>
          <CreatorFileUploader productId={product.id} kind="image" accept="image/png,image/jpeg,image/webp" enabled={canUploadImage} />
          {product.thumbnail_url ? (
            <p className="truncate text-xs text-muted">Current thumbnail: {product.thumbnail_url}</p>
          ) : null}
        </div>
      </div>

      <CreatorProductForm
        product={{
          ...product,
          regular_price: Number(product.regular_price),
          sale_price: product.sale_price !== null ? Number(product.sale_price) : null,
        }}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        autoApprove={settings.creator.auto_approve_products}
        platformFeePercent={feeRate}
      />
    </div>
  );
}
