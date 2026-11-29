"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { slugify } from "@/lib/utils";
import { categorySchema, formToObject, productSchema, zodFieldErrors } from "@/lib/validation/schemas";
import { adminAction, adminFormAction, dbError, str, uuid } from "@/actions/admin/helpers";
import type { Json } from "@/types/database";

async function syncTags(productId: string, names: string[]) {
  const db = createAdminClient();
  await db.from("product_tags").delete().eq("product_id", productId);
  if (!names.length) return;
  const rows = names.map((n) => ({ name: n.slice(0, 60), slug: slugify(n) })).filter((t) => t.slug);
  const { data: tags } = await db.from("tags").upsert(rows, { onConflict: "slug" }).select("id");
  if (tags?.length) await db.from("product_tags").insert(tags.map((t) => ({ product_id: productId, tag_id: t.id })));
}

export const saveProductAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const raw = formToObject(fd);
  if (!raw.slug && typeof raw.title === "string") raw.slug = slugify(raw.title);
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  const { tags, faq, ...p } = parsed.data;
  const db = createAdminClient();
  const values = { ...p, faq: faq as unknown as Json, published_at: p.status === "published" ? undefined : undefined };

  if (id) {
    const { data: before } = await db.from("products").select("status, published_at, current_version").eq("id", id).single();
    const { error } = await db
      .from("products")
      .update({ ...values, published_at: p.status === "published" && !before?.published_at ? new Date().toISOString() : before?.published_at ?? null })
      .eq("id", id);
    if (error) return { error: dbError(error)! };
    if (before && before.current_version !== p.current_version) {
      await db.from("product_versions").update({ is_current: false }).eq("product_id", id);
      await db.from("product_versions").upsert({ product_id: id, version: p.current_version, is_current: true, created_by: admin.id }, { onConflict: "product_id,version" });
    }
    await syncTags(id, tags);
    await audit(admin.id, "product.update", "product", id, { status: p.status });
    revalidatePath("/", "layout");
    return { ok: true, message: "Product saved." };
  }

  const { data, error } = await db
    .from("products")
    .insert({ ...values, created_by: admin.id, published_at: p.status === "published" ? new Date().toISOString() : null })
    .select("id")
    .single();
  if (error || !data) return { error: dbError(error)! };
  await db.from("product_versions").insert({ product_id: data.id, version: p.current_version, changelog: "Initial release.", is_current: true, created_by: admin.id });
  await syncTags(data.id, tags);
  await audit(admin.id, "product.create", "product", data.id, { title: p.title });
  revalidatePath("/", "layout");
  redirect(`/admin/products/${data.id}?created=1`);
});

export const setProductStatusAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") as "draft" | "published" | "archived";
  if (!["draft", "published", "archived"].includes(status)) throw new Error("Invalid status");
  const db = createAdminClient();
  const { data: p } = await db.from("products").select("published_at").eq("id", id).single();
  await db.from("products").update({ status, published_at: status === "published" && !p?.published_at ? new Date().toISOString() : p?.published_at ?? null }).eq("id", id);
  await audit(admin.id, `product.${status}`, "product", id);
  revalidatePath("/", "layout");
});

export const deleteProductAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const db = createAdminClient();
  const { count } = await db.from("order_items").select("id", { count: "exact", head: true }).eq("product_id", id);
  if ((count ?? 0) > 0) {
    // Products with sales are archived (customers keep their downloads), never hard-deleted.
    await db.from("products").update({ status: "archived" }).eq("id", id);
    await audit(admin.id, "product.archive_instead_of_delete", "product", id);
  } else {
    await db.from("products").delete().eq("id", id);
    await audit(admin.id, "product.delete", "product", id);
  }
  revalidatePath("/", "layout");
  redirect("/admin/products");
});

export const createVersionAction = adminAction(async (admin, fd) => {
  const productId = uuid(fd, "product_id");
  const version = str(fd, "version");
  if (!/^[0-9A-Za-z.+-]{1,30}$/.test(version)) return { error: "Version must look like 1.2.3" };
  const changelog = str(fd, "changelog").slice(0, 20000);
  const makeCurrent = fd.get("make_current") === "on";
  const db = createAdminClient();
  if (makeCurrent) await db.from("product_versions").update({ is_current: false }).eq("product_id", productId);
  const { error } = await db.from("product_versions").insert({ product_id: productId, version, changelog, is_current: makeCurrent, created_by: admin.id });
  if (error) return { error: dbError(error)! };
  if (makeCurrent) await db.from("products").update({ current_version: version }).eq("id", productId);
  await audit(admin.id, "product.version_create", "product", productId, { version });
  revalidatePath(`/admin/products/${productId}`);
  return { ok: true, message: `Version ${version} created.` };
});

export const setCurrentVersionAction = adminFormAction(async (admin, fd) => {
  const productId = uuid(fd, "product_id");
  const versionId = uuid(fd, "version_id");
  const db = createAdminClient();
  const { data: v } = await db.from("product_versions").select("version").eq("id", versionId).eq("product_id", productId).single();
  if (!v) throw new Error("Version not found");
  await db.from("product_versions").update({ is_current: false }).eq("product_id", productId);
  await db.from("product_versions").update({ is_current: true }).eq("id", versionId);
  await db.from("products").update({ current_version: v.version }).eq("id", productId);
  await audit(admin.id, "product.version_current", "product", productId, { version: v.version });
  revalidatePath(`/admin/products/${productId}`);
});

export const toggleFileActiveAction = adminFormAction(async (admin, fd) => {
  const fileId = uuid(fd, "file_id");
  const active = fd.get("active") === "1";
  const db = createAdminClient();
  const { data } = await db.from("product_files").update({ is_active: active }).eq("id", fileId).select("product_id").single();
  await audit(admin.id, active ? "file.activate" : "file.deactivate", "product_file", fileId);
  if (data) revalidatePath(`/admin/products/${data.product_id}`);
});

export const addImageUrlAction = adminAction(async (admin, fd) => {
  const productId = uuid(fd, "product_id");
  const url = str(fd, "url");
  if (!/^https:\/\//.test(url) && !url.startsWith("/")) return { error: "Enter an https:// URL or a /public path." };
  const db = createAdminClient();
  const { count } = await db.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", productId);
  await db.from("product_images").insert({ product_id: productId, url, alt: str(fd, "alt") || null, sort_order: count ?? 0 });
  await audit(admin.id, "product.image_add", "product", productId);
  revalidatePath(`/admin/products/${productId}`);
  return { ok: true, message: "Image added." };
});

export const deleteImageAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "image_id");
  const db = createAdminClient();
  const { data } = await db.from("product_images").delete().eq("id", id).select("product_id").single();
  await audit(admin.id, "product.image_delete", "product_image", id);
  if (data) revalidatePath(`/admin/products/${data.product_id}`);
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export const saveCategoryAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const raw = formToObject(fd);
  if (!raw.slug && typeof raw.name === "string") raw.slug = slugify(raw.name);
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  if (id && parsed.data.parent_id === id) return { error: "A category can't be its own parent." };
  const db = createAdminClient();
  const { error } = id ? await db.from("categories").update(parsed.data).eq("id", id) : await db.from("categories").insert(parsed.data);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, id ? "category.update" : "category.create", "category", id, { name: parsed.data.name });
  revalidatePath("/", "layout");
  return { ok: true, message: "Category saved." };
});

export const deleteCategoryAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const db = createAdminClient();
  await db.from("products").update({ category_id: null }).eq("category_id", id);
  await db.from("categories").update({ parent_id: null }).eq("parent_id", id);
  await db.from("categories").delete().eq("id", id);
  await audit(admin.id, "category.delete", "category", id);
  revalidatePath("/", "layout");
});

export const moveCategoryAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const dir = str(fd, "dir") === "up" ? -1 : 1;
  const db = createAdminClient();
  const { data: cats } = await db.from("categories").select("id, sort_order, parent_id").order("sort_order");
  const me = cats?.find((c) => c.id === id);
  if (!cats || !me) return;
  const siblings = cats.filter((c) => c.parent_id === me.parent_id);
  const i = siblings.findIndex((c) => c.id === id);
  const other = siblings[i + dir];
  if (!other) return;
  // Normalise and swap.
  const reordered = [...siblings];
  [reordered[i], reordered[i + dir]] = [reordered[i + dir], reordered[i]];
  await Promise.all(reordered.map((c, idx) => db.from("categories").update({ sort_order: idx + 1 }).eq("id", c.id)));
  await audit(admin.id, "category.reorder", "category", id);
  revalidatePath("/", "layout");
});
