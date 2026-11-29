"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { safeSend } from "@/lib/email/send";
import { appUrl } from "@/lib/env";
import { couponSchema, formToObject, planSchema, zodFieldErrors } from "@/lib/validation/schemas";
import { adminAction, adminFormAction, dbError, str, uuid } from "@/actions/admin/helpers";

// Membership plans -------------------------------------------------------------
export const savePlanAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const parsed = planSchema.safeParse(formToObject(fd, ["included_product_ids"]));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  const { included_product_ids, ...plan } = parsed.data;
  const db = createAdminClient();
  let planId = id;
  if (id) {
    const { error } = await db.from("membership_plans").update(plan).eq("id", id);
    if (error) return { error: dbError(error)! };
  } else {
    const { data, error } = await db.from("membership_plans").insert(plan).select("id").single();
    if (error || !data) return { error: dbError(error)! };
    planId = data.id;
  }
  await db.from("membership_products").delete().eq("plan_id", planId!);
  if (included_product_ids.length) await db.from("membership_products").insert(included_product_ids.map((p) => ({ plan_id: planId!, product_id: p })));
  await audit(admin.id, id ? "plan.update" : "plan.create", "membership_plan", planId, { name: plan.name, price: plan.price });
  revalidatePath("/membership");
  revalidatePath("/admin/memberships");
  if (!id) redirect(`/admin/memberships/plans/${planId}?created=1`);
  return { ok: true, message: "Plan saved." };
});

// Coupons ----------------------------------------------------------------------
export const saveCouponAction = adminAction(async (admin, fd) => {
  const id = str(fd, "id") || null;
  const parsed = couponSchema.safeParse(formToObject(fd, ["product_ids", "category_ids"]));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: zodFieldErrors(parsed.error) };
  const c = parsed.data;
  const values = {
    ...c,
    starts_at: c.starts_at ? new Date(c.starts_at).toISOString() : null,
    expires_at: c.expires_at ? new Date(c.expires_at).toISOString() : null,
  };
  const db = createAdminClient();
  const { error } = id ? await db.from("coupons").update(values).eq("id", id) : await db.from("coupons").insert(values);
  if (error) return { error: dbError(error)! };
  await audit(admin.id, id ? "coupon.update" : "coupon.create", "coupon", id, { code: c.code });
  revalidatePath("/admin/coupons");
  if (!id) redirect("/admin/coupons?created=1");
  return { ok: true, message: "Coupon saved." };
});

export const deleteCouponAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const db = createAdminClient();
  const { count } = await db.from("coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", id);
  if ((count ?? 0) > 0) await db.from("coupons").update({ is_active: false }).eq("id", id);
  else await db.from("coupons").delete().eq("id", id);
  await audit(admin.id, "coupon.delete", "coupon", id);
  revalidatePath("/admin/coupons");
});

// Reviews ----------------------------------------------------------------------
export const moderateReviewAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const action = str(fd, "action");
  const db = createAdminClient();
  if (action === "delete") await db.from("reviews").delete().eq("id", id);
  else if (action === "approve" || action === "reject") await db.from("reviews").update({ status: action === "approve" ? "approved" : "rejected" }).eq("id", id);
  else throw new Error("Unknown action");
  await audit(admin.id, `review.${action}`, "review", id);
  revalidatePath("/admin/reviews");
  revalidatePath("/", "layout");
});

export const respondReviewAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "id");
  const response = str(fd, "admin_response").slice(0, 2000);
  await createAdminClient().from("reviews").update({ admin_response: response || null, responded_at: response ? new Date().toISOString() : null }).eq("id", id);
  await audit(admin.id, "review.respond", "review", id);
  revalidatePath("/admin/reviews");
  return { ok: true, message: "Response saved." };
});

// Support ----------------------------------------------------------------------
export const staffReplyAction = adminAction(async (admin, fd) => {
  const ticketId = uuid(fd, "ticket_id");
  const body = str(fd, "body");
  if (!body) return { error: "Reply cannot be empty." };
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("ticket_number, subject, status, profiles(email, full_name)").eq("id", ticketId).single();
  if (!t) return { error: "Ticket not found." };
  await db.from("support_messages").insert({ ticket_id: ticketId, body: body.slice(0, 10000), is_staff: true, sender_id: admin.id });
  await safeSend(t.profiles?.email, {
    template: "ticket_update",
    data: { name: t.profiles?.full_name ?? "there", ticketNumber: t.ticket_number, subject: t.subject, message: body.slice(0, 1000), url: `${appUrl()}/account/support/${ticketId}` },
  });
  await audit(admin.id, "ticket.reply", "support_ticket", ticketId);
  revalidatePath(`/admin/support/${ticketId}`);
  return { ok: true, message: "Reply sent." };
});

export const setTicketStatusAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "ticket_id");
  const status = str(fd, "status") as "open" | "awaiting_customer" | "awaiting_staff" | "resolved" | "closed";
  const priority = str(fd, "priority") as "low" | "normal" | "high" | "urgent";
  if (!["open", "awaiting_customer", "awaiting_staff", "resolved", "closed"].includes(status)) throw new Error("Invalid status");
  const update: { status: typeof status; closed_at: string | null; priority?: typeof priority } = { status, closed_at: status === "closed" ? new Date().toISOString() : null };
  if (["low", "normal", "high", "urgent"].includes(priority)) update.priority = priority;
  await createAdminClient().from("support_tickets").update(update).eq("id", id);
  await audit(admin.id, "ticket.status", "support_ticket", id, { status });
  revalidatePath(`/admin/support/${id}`);
});
