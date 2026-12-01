"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { assertUser, getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { audit } from "@/lib/security/audit";
import { safeSend } from "@/lib/email/send";
import { appUrl, getServerEnv } from "@/lib/env";
import { profileSchema, reviewSchema, ticketReplySchema, ticketSchema, zodFieldErrors, type ActionState } from "@/lib/validation/schemas";

export async function updateProfileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: "Please check the form.", fieldErrors: zodFieldErrors(parsed.error) };
  const { company, address, city, country, ...rest } = parsed.data;
  // Session client + column-level grants: role/status/email cannot be changed here.
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ ...rest, billing_address: { company, address, city, country } }).eq("id", user.id);
  if (error) return { error: "Could not save your profile." };
  revalidatePath("/account", "layout");
  return { ok: true, message: "Profile saved." };
}

export async function toggleWishlistAction(fd: FormData) {
  const user = await getSessionUser();
  const productId = z.uuid().safeParse(fd.get("productId"));
  if (!productId.success) return;
  if (!user) redirect(`/login?next=${encodeURIComponent(String(fd.get("returnTo") ?? "/"))}`);
  const supabase = await createClient();
  const { data } = await supabase.from("wishlists").select("id").eq("user_id", user.id).eq("product_id", productId.data).maybeSingle();
  if (data) await supabase.from("wishlists").delete().eq("id", data.id);
  else await supabase.from("wishlists").insert({ user_id: user.id, product_id: productId.data });
  revalidatePath("/account/wishlist");
  revalidatePath("/products/[slug]", "page");
}

export async function submitReviewAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  const parsed = reviewSchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: "Please check your review.", fieldErrors: zodFieldErrors(parsed.error) };
  const supabase = await createClient();
  // RLS insert policy requires an active purchase entitlement (verified purchaser).
  const { data: existing } = await supabase.from("reviews").select("id").eq("product_id", parsed.data.product_id).eq("user_id", user.id).maybeSingle();
  const payload = {
    product_id: parsed.data.product_id,
    user_id: user.id,
    reviewer_name: user.profile.full_name || user.email.split("@")[0],
    rating: parsed.data.rating,
    title: parsed.data.title,
    body: parsed.data.body,
  };
  // Edits may only change the review content (column grants + trigger enforce this; the edit goes back to moderation).
  const { error } = existing
    ? await supabase.from("reviews").update({ rating: payload.rating, title: payload.title, body: payload.body }).eq("id", existing.id)
    : await supabase.from("reviews").insert(payload);
  if (error) return { error: "Only verified purchasers can review this product." };
  revalidatePath("/account/reviews");
  return { ok: true, message: "Thanks! Your review will appear after moderation." };
}

export async function createTicketAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  if (!(await rateLimit("support", user.id))) return { error: "You've opened many tickets recently. Please wait." };
  const parsed = ticketSchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: "Please check the form.", fieldErrors: zodFieldErrors(parsed.error) };
  const supabase = await createClient();
  if (parsed.data.order_id) {
    const { data: own } = await supabase.from("orders").select("id").eq("id", parsed.data.order_id).maybeSingle();
    if (!own) return { error: "Order not found." };
  }
  const { data, error } = await supabase
    .from("support_tickets")
    .insert({ user_id: user.id, subject: parsed.data.subject, description: parsed.data.description, priority: parsed.data.priority, order_id: parsed.data.order_id })
    .select("id")
    .single();
  if (error || !data) return { error: "Could not create the ticket." };
  const { data: t } = await createAdminClient().from("support_tickets").select("ticket_number").eq("id", data.id).single();
  const ticketNumber = t?.ticket_number ?? data.id.slice(0, 8);
  await safeSend(user.email, { template: "ticket_created", data: { name: user.profile.full_name || "there", ticketNumber, subject: parsed.data.subject, url: `${appUrl()}/account/support/${data.id}` } }, `ticket_created:${data.id}`);
  await safeSend(getServerEnv().ADMIN_NOTIFICATION_EMAIL, { template: "admin_new_ticket", data: { ticketNumber, subject: parsed.data.subject, priority: parsed.data.priority ?? "normal", customer: user.email, url: `${appUrl()}/admin/support/${data.id}` } }, `admin_new_ticket:${data.id}`);
  redirect(`/account/support/${data.id}`);
}

export async function replyTicketAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  if (!(await rateLimit("support", `reply:${user.id}`, { limit: 60, windowSeconds: 3600 }))) return { error: "Too many messages. Please wait." };
  const parsed = ticketReplySchema.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: "Message cannot be empty." };
  const supabase = await createClient();
  const { error } = await supabase.from("support_messages").insert({ ticket_id: parsed.data.ticket_id, body: parsed.data.body, sender_id: user.id });
  if (error) return { error: "Could not send your message (ticket may be closed)." };
  revalidatePath(`/account/support/${parsed.data.ticket_id}`);
  return { ok: true, message: "Message sent." };
}

export async function markNotificationsReadAction() {
  const user = await assertUser();
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/account");
}

export async function setMembershipAutoRenewAction(fd: FormData) {
  const user = await assertUser();
  const id = z.uuid().parse(fd.get("membershipId"));
  const cancel = fd.get("cancel") === "1";
  const db = createAdminClient();
  const { data: m } = await db.from("memberships").select("id, user_id, status").eq("id", id).maybeSingle();
  if (!m || m.user_id !== user.id || m.status !== "active") return;
  // Cancellation stops renewal; access continues until the paid period ends.
  await db.from("memberships").update({ auto_renew: !cancel, cancelled_at: cancel ? new Date().toISOString() : null }).eq("id", id);
  await db.from("membership_history").insert({ membership_id: id, action: cancel ? "cancel_requested" : "renewal_resumed", actor_id: user.id });
  await audit(user.id, cancel ? "membership.cancel" : "membership.resume", "membership", id);
  revalidatePath("/account/membership");
}

export async function deactivateLicenseDomainAction(fd: FormData) {
  const user = await assertUser();
  const activationId = z.uuid().parse(fd.get("activationId"));
  const db = createAdminClient();
  const { data } = await db.from("license_activations").select("id, licenses(user_id)").eq("id", activationId).maybeSingle();
  if (!data || data.licenses?.user_id !== user.id) return;
  await db.from("license_activations").update({ deactivated_at: new Date().toISOString() }).eq("id", activationId);
  revalidatePath("/account/licenses");
}
