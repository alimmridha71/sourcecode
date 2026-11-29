"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { deleteObject, storageMode } from "@/lib/cloudflare/r2";
import { adminAction, adminFormAction, dbError, str, uuid } from "@/actions/admin/helpers";

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------
export const updateCustomerProfileAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "user_id");
  const full_name = str(fd, "full_name").slice(0, 120);
  const phone = str(fd, "phone").slice(0, 20);
  if (full_name.length < 2) return { error: "Name is required." };
  if (phone && !/^\+?[0-9 -]{6,20}$/.test(phone)) return { error: "Enter a valid phone number." };
  const { error } = await createAdminClient().from("profiles").update({ full_name, phone: phone || null }).eq("id", id);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, "customer.update", "user", id, { full_name, phone });
  revalidatePath(`/admin/customers/${id}`);
  return { ok: true, message: "Customer updated." };
});

/**
 * Permanently deletes a login account. Orders, payments and invoices are KEPT
 * (their user link is cleared) because they are financial records; the person's
 * profile, cart, wishlist, entitlements, licenses and tickets are removed.
 */
export const deleteCustomerAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "user_id");
  if (id === admin.id) throw new Error("You can't delete your own account here.");
  const db = createAdminClient();
  const { data: target } = await db.from("profiles").select("email, user_roles!user_roles_user_id_fkey(role)").eq("id", id).maybeSingle();
  if (!target) redirect("/admin/customers");
  const role = target.user_roles?.role ?? "customer";
  if (role !== "customer" && admin.role !== "super_admin") throw new Error("Only a super admin can delete admin accounts.");
  const { error } = await db.auth.admin.deleteUser(id);
  if (error) throw new Error(`Could not delete account: ${error.message}`);
  await audit(admin.id, "customer.delete", "user", id, { email: target.email, role });
  revalidatePath("/admin/customers");
  redirect("/admin/customers?deleted=1");
});

// ---------------------------------------------------------------------------
// Membership plans
// ---------------------------------------------------------------------------
export const deletePlanAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const db = createAdminClient();
  const { count } = await db.from("memberships").select("id", { count: "exact", head: true }).eq("plan_id", id);
  if ((count ?? 0) > 0) {
    // Plans with members are hidden instead, so existing memberships keep working.
    await db.from("membership_plans").update({ is_active: false }).eq("id", id);
    await audit(admin.id, "plan.deactivate_instead_of_delete", "membership_plan", id, { members: count });
  } else {
    await db.from("membership_plans").delete().eq("id", id);
    await audit(admin.id, "plan.delete", "membership_plan", id);
  }
  revalidatePath("/admin/memberships");
  revalidatePath("/membership");
  redirect("/admin/memberships");
});

// ---------------------------------------------------------------------------
// CMS pages
// ---------------------------------------------------------------------------
export const deletePageAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const { data } = await createAdminClient().from("pages").delete().eq("id", id).select("slug").maybeSingle();
  await audit(admin.id, "page.delete", "page", id, { slug: data?.slug });
  revalidatePath("/admin/content");
  if (data?.slug) revalidatePath(`/pages/${data.slug}`);
});

// ---------------------------------------------------------------------------
// Support tickets
// ---------------------------------------------------------------------------
export const deleteTicketAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "ticket_id");
  const { data } = await createAdminClient().from("support_tickets").delete().eq("id", id).select("ticket_number").maybeSingle();
  await audit(admin.id, "ticket.delete", "support_ticket", id, { number: data?.ticket_number });
  revalidatePath("/admin/support");
  redirect("/admin/support");
});

// ---------------------------------------------------------------------------
// Product versions & files
// ---------------------------------------------------------------------------
export const deleteVersionAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "version_id");
  const db = createAdminClient();
  const { data: v } = await db.from("product_versions").select("product_id, version, is_current").eq("id", id).single();
  if (!v) return;
  if (v.is_current) throw new Error("Make another version current before deleting this one.");
  await db.from("product_versions").delete().eq("id", id);
  await audit(admin.id, "product.version_delete", "product", v.product_id, { version: v.version });
  revalidatePath(`/admin/products/${v.product_id}`);
});

/** Deletes a product file record AND the object in storage. Download history is kept. */
export const deleteFileAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "file_id");
  const db = createAdminClient();
  const { data: f } = await db.from("product_files").select("product_id, storage_key, file_name").eq("id", id).single();
  if (!f) return;
  if (storageMode()) {
    try {
      await deleteObject(f.storage_key);
    } catch (e) {
      console.error("storage delete failed", e);
    }
  }
  await db.from("product_files").delete().eq("id", id);
  await audit(admin.id, "file.delete", "product", f.product_id, { file: f.file_name });
  revalidatePath(`/admin/products/${f.product_id}`);
});

// ---------------------------------------------------------------------------
// Homepage sections
// ---------------------------------------------------------------------------
export const deleteSectionAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  await createAdminClient().from("homepage_sections").delete().eq("id", id);
  await audit(admin.id, "content.section_delete", "homepage_section", id);
  revalidatePath("/", "layout");
});

// ---------------------------------------------------------------------------
// Video reviews (/reviews)
// ---------------------------------------------------------------------------
export const saveVideoAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const { youtubeId } = await import("@/lib/youtube");
  const yt = youtubeId(str(fd, "youtube_url"));
  if (!yt) return { error: "Paste a YouTube link, e.g. https://www.youtube.com/watch?v=XXXXXXXXXXX" };
  const title = str(fd, "title");
  if (title.length < 2) return { error: "Add a title." };
  const kind = ["review", "tutorial", "setup"].includes(str(fd, "kind")) ? str(fd, "kind") : "review";
  const productId = str(fd, "product_id") || null;
  const values = {
    title: title.slice(0, 200),
    description: str(fd, "description").slice(0, 500) || null,
    youtube_id: yt,
    kind,
    product_id: productId,
    sort_order: Math.trunc(Number(str(fd, "sort_order")) || 0),
    is_active: fd.get("is_active") === "on",
  };
  const db = createAdminClient();
  const { error } = id ? await db.from("video_reviews").update(values).eq("id", id) : await db.from("video_reviews").insert(values);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, id ? "video.update" : "video.create", "video_review", id, { youtube: yt });
  revalidatePath("/reviews");
  revalidatePath("/admin/videos");
  return { ok: true, message: "Video saved." };
});

export const deleteVideoAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  await createAdminClient().from("video_reviews").delete().eq("id", id);
  await audit(admin.id, "video.delete", "video_review", id);
  revalidatePath("/reviews");
  revalidatePath("/admin/videos");
});
