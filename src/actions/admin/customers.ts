"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { audit } from "@/lib/security/audit";
import { safeSend } from "@/lib/email/send";
import { appUrl } from "@/lib/env";
import { formatDate } from "@/lib/utils";
import { adminAction, adminFormAction, str, uuid } from "@/actions/admin/helpers";

export const setCustomerStatusAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "user_id");
  const suspend = fd.get("suspend") === "1";
  if (id === admin.id) return { error: "You can't suspend yourself." };
  const db = createAdminClient();
  const { data: role } = await db.from("user_roles").select("role").eq("user_id", id).single();
  if (role?.role === "super_admin" && admin.role !== "super_admin") return { error: "Only a super admin can suspend a super admin." };
  await db.from("profiles").update({ status: suspend ? "suspended" : "active", suspended_reason: suspend ? str(fd, "reason") || null : null }).eq("id", id);
  await audit(admin.id, suspend ? "customer.suspend" : "customer.restore", "user", id, { reason: str(fd, "reason") });
  revalidatePath(`/admin/customers/${id}`);
  return { ok: true, message: suspend ? "Account suspended." : "Account restored." };
});

/** Only super admins can change roles, and never their own. */
export const setRoleAction = adminAction(
  async (admin, fd) => {
    const id = uuid(fd, "user_id");
    const role = str(fd, "role") as "customer" | "admin" | "super_admin";
    if (!["customer", "admin", "super_admin"].includes(role)) return { error: "Invalid role." };
    if (id === admin.id) return { error: "You can't change your own role." };
    await createAdminClient().from("user_roles").update({ role, granted_by: admin.id }).eq("user_id", id);
    await audit(admin.id, "user.role_change", "user", id, { role });
    revalidatePath(`/admin/customers/${id}`);
    return { ok: true, message: `Role set to ${role}.` };
  },
  { superAdmin: true },
);

export const grantEntitlementAction = adminAction(async (admin, fd) => {
  const userId = uuid(fd, "user_id");
  const productId = uuid(fd, "product_id");
  const limit = Number(str(fd, "download_limit")) || null;
  const db = createAdminClient();
  const { data: product } = await db.from("products").select("max_activations").eq("id", productId).single();
  const { data: ent, error } = await db
    .from("entitlements")
    .upsert({ user_id: userId, product_id: productId, source: "admin_grant", status: "active", download_limit: limit, downloads_used: 0, granted_by: admin.id, revoked_at: null, revoke_reason: null }, { onConflict: "user_id,product_id" })
    .select("id")
    .single();
  if (error || !ent) return { error: error?.message ?? "Could not grant access." };
  await db.from("licenses").upsert(
    { entitlement_id: ent.id, user_id: userId, product_id: productId, license_key: await newLicenseKey(), max_activations: product?.max_activations ?? 1, status: "active" },
    { onConflict: "entitlement_id", ignoreDuplicates: true },
  );
  await audit(admin.id, "entitlement.grant", "user", userId, { productId });
  revalidatePath(`/admin/customers/${userId}`);
  return { ok: true, message: "Access granted." };
});

async function newLicenseKey() {
  const h = crypto.randomUUID().replace(/-/g, "").toUpperCase();
  return `SH-${h.slice(0, 5)}-${h.slice(5, 10)}-${h.slice(10, 15)}-${h.slice(15, 20)}`;
}

export const setEntitlementStatusAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "entitlement_id");
  const revoke = fd.get("revoke") === "1";
  const db = createAdminClient();
  const { data } = await db
    .from("entitlements")
    .update(revoke ? { status: "revoked", revoked_at: new Date().toISOString(), revoke_reason: "admin" } : { status: "active", revoked_at: null, revoke_reason: null })
    .eq("id", id)
    .select("user_id")
    .single();
  await db.from("licenses").update({ status: revoke ? "revoked" : "active" }).eq("entitlement_id", id);
  await audit(admin.id, revoke ? "entitlement.revoke" : "entitlement.restore", "entitlement", id);
  if (data) revalidatePath(`/admin/customers/${data.user_id}`);
});

export const resetDownloadsAction = adminFormAction(async (admin, fd) => {
  const id = uuid(fd, "entitlement_id");
  const { data } = await createAdminClient().from("entitlements").update({ downloads_used: 0 }).eq("id", id).select("user_id").single();
  await audit(admin.id, "entitlement.reset_downloads", "entitlement", id);
  if (data) revalidatePath(`/admin/customers/${data.user_id}`);
});

// ---------------------------------------------------------------------------
// Memberships (customer side)
// ---------------------------------------------------------------------------
export const grantMembershipAction = adminAction(async (admin, fd) => {
  const userId = uuid(fd, "user_id");
  const planId = uuid(fd, "plan_id");
  const db = createAdminClient();
  const { error } = await db.rpc("activate_membership", { p_user: userId, p_plan: planId, p_order: null as unknown as string, p_actor: admin.id });
  if (error) return { error: error.message };
  await audit(admin.id, "membership.grant", "user", userId, { planId });
  revalidatePath(`/admin/customers/${userId}`);
  revalidatePath("/admin/memberships");
  return { ok: true, message: "Membership granted." };
});

export const extendMembershipAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "membership_id");
  const days = Math.trunc(Number(str(fd, "days")));
  if (!(days > 0 && days <= 3650)) return { error: "Enter 1–3650 days." };
  const db = createAdminClient();
  const { data: m } = await db.from("memberships").select("id, user_id, expires_at, status, membership_plans(name), profiles(email, full_name)").eq("id", id).single();
  if (!m) return { error: "Membership not found." };
  if (!m.expires_at) return { error: "Lifetime memberships don't expire." };
  const base = Math.max(new Date(m.expires_at).getTime(), Date.now());
  const next = new Date(base + days * 86400000).toISOString();
  await db.from("memberships").update({ expires_at: next, status: "active" }).eq("id", id);
  await db.from("membership_history").insert({ membership_id: id, action: "extended", previous_expires_at: m.expires_at, new_expires_at: next, actor_id: admin.id, note: `${days} days` });
  await audit(admin.id, "membership.extend", "membership", id, { days });
  await safeSend(m.profiles?.email, { template: "membership_renewed", data: { name: m.profiles?.full_name ?? "there", plan: m.membership_plans?.name ?? "Membership", expires: formatDate(next), url: `${appUrl()}/account/membership` } });
  revalidatePath("/admin/memberships");
  return { ok: true, message: `Extended to ${formatDate(next)}.` };
});

export const setMembershipStatusAction = adminAction(async (admin, fd) => {
  const id = uuid(fd, "membership_id");
  const action = str(fd, "action");
  const reason = str(fd, "reason");
  const db = createAdminClient();
  if (action === "revoke") {
    if (reason.length < 5) return { error: "A reason is required to revoke a membership." };
    await db.from("memberships").update({ status: "revoked", revoked_at: new Date().toISOString(), revoke_reason: reason }).eq("id", id);
  } else if (action === "cancel") {
    await db.from("memberships").update({ status: "cancelled", cancelled_at: new Date().toISOString(), auto_renew: false }).eq("id", id);
  } else if (action === "restore") {
    await db.from("memberships").update({ status: "active", revoked_at: null, revoke_reason: null, cancelled_at: null }).eq("id", id);
  } else return { error: "Unknown action." };
  await db.from("membership_history").insert({ membership_id: id, action, actor_id: admin.id, note: reason || null });
  await audit(admin.id, `membership.${action}`, "membership", id, { reason });
  revalidatePath("/admin/memberships");
  return { ok: true, message: `Membership ${action}d.` };
});
