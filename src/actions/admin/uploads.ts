"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { headObject, imageStorageAvailable, publicAssetUrl, readObjectHead, signedUploadUrl, deleteObject, storageMode } from "@/lib/cloudflare/r2";
import { MAX_BINDING_UPLOAD_BYTES, sanitizeFileName, sniffMatchesExtension, validateUpload, type UploadKind } from "@/lib/cloudflare/files";
import { audit } from "@/lib/security/audit";

type UploadRequest = { productId: string; fileName: string; size: number; kind: Exclude<UploadKind, "attachment">; versionId?: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Step 1: validate and return a presigned PUT URL. The browser uploads straight to R2. */
export async function createUploadUrlAction(req: UploadRequest): Promise<{ ok: true; url: string; key: string; contentType: string } | { ok: false; error: string }> {
  await assertAdmin();
  if (!storageMode()) return { ok: false, error: "File storage (Cloudflare R2) is not configured." };
  if (req.kind === "image" && !imageStorageAvailable()) return { ok: false, error: "Image storage is not configured." };
  if (!UUID.test(req.productId) || (req.versionId && !UUID.test(req.versionId))) return { ok: false, error: "Invalid product." };
  const v = validateUpload(req.kind, req.fileName, Number(req.size));
  if (!v.ok) return { ok: false, error: v.error };
  if (storageMode() === "binding" && Number(req.size) > MAX_BINDING_UPLOAD_BYTES) {
    return { ok: false, error: "Files over 95 MB cannot be uploaded through the site. Remove node_modules / vendor / build folders, or split the archive into parts (part1.zip, part2.zip)." };
  }

  const db = createAdminClient();
  const { data: product } = await db.from("products").select("id, slug").eq("id", req.productId).maybeSingle();
  if (!product) return { ok: false, error: "Product not found." };

  const safe = sanitizeFileName(req.fileName);
  const key = req.kind === "source" ? `products/${product.id}/${crypto.randomUUID()}/${safe}` : `images/${product.slug}/${crypto.randomUUID()}-${safe}`;
  const url = await signedUploadUrl({ key, contentType: v.mime, contentLength: Number(req.size), bucket: req.kind === "image" ? "public" : "private" });
  return { ok: true, url, key, contentType: v.mime };
}

/** Step 2: confirm the object exists with the declared size and type, then record it. */
export async function registerUploadAction(req: UploadRequest & { key: string; replaceExisting?: boolean; asThumbnail?: boolean }): Promise<{ ok: boolean; error?: string }> {
  const admin = await assertAdmin();
  if (!UUID.test(req.productId)) return { ok: false, error: "Invalid product." };
  const v = validateUpload(req.kind, req.fileName, Number(req.size));
  if (!v.ok) return { ok: false, error: v.error };
  const expectedPrefix = req.kind === "source" ? `products/${req.productId}/` : "images/";
  if (!req.key.startsWith(expectedPrefix) || req.key.includes("..")) return { ok: false, error: "Invalid storage key." };

  const head = await headObject(req.key, req.kind === "image" ? "public" : "private");
  if (!head || head.size !== Number(req.size)) return { ok: false, error: "Upload not found or size mismatch. Please retry." };

  const db = createAdminClient();
  if (req.kind === "source") {
    const bytes = await readObjectHead(req.key);
    if (!sniffMatchesExtension(v.ext, bytes)) {
      await deleteObject(req.key);
      return { ok: false, error: `The file content doesn't match its .${v.ext} extension.` };
    }
    if (req.replaceExisting) {
      let q = db.from("product_files").update({ is_active: false }).eq("product_id", req.productId);
      q = req.versionId ? q.eq("version_id", req.versionId) : q.is("version_id", null);
      await q;
    }
    const { error } = await db.from("product_files").insert({
      product_id: req.productId,
      version_id: req.versionId || null,
      storage_key: req.key,
      file_name: sanitizeFileName(req.fileName),
      file_ext: v.ext,
      file_size: head.size,
      mime_type: v.mime,
      uploaded_by: admin.id,
    });
    if (error) return { ok: false, error: error.message };
    await audit(admin.id, req.replaceExisting ? "file.replace" : "file.upload", "product", req.productId, { file: req.fileName, size: head.size });
  } else {
    const url = publicAssetUrl(req.key);
    if (req.asThumbnail) await db.from("products").update({ thumbnail_url: url }).eq("id", req.productId);
    else {
      const { count } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", req.productId);
      await db.from("product_images").insert({ product_id: req.productId, url, sort_order: count ?? 0 });
    }
    await audit(admin.id, "image.upload", "product", req.productId);
  }
  revalidatePath(`/admin/products/${req.productId}`);
  return { ok: true };
}
