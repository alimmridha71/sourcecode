import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import type { Tables } from "@/types/database";

export type AppRole = "customer" | "admin" | "super_admin";

export type SessionUser = {
  id: string;
  email: string;
  emailConfirmed: boolean;
  profile: Tables<"profiles">;
  role: AppRole;
};

export class AuthError extends Error {
  constructor(public code: "unauthenticated" | "forbidden" | "suspended") {
    super(code);
  }
}

/**
 * Returns the verified current user (validated against Supabase Auth, not just the
 * cookie), with role and status read server-side from the database.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const admin = createAdminClient();
  const [{ data: profile }, { data: roleRow }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", data.user.id).maybeSingle(),
    admin.from("user_roles").select("role").eq("user_id", data.user.id).maybeSingle(),
  ]);
  if (!profile) return null;

  return {
    id: data.user.id,
    email: data.user.email ?? profile.email,
    emailConfirmed: Boolean(data.user.email_confirmed_at),
    profile,
    role: (roleRow?.role ?? "customer") as AppRole,
  };
});

export function isAdminRole(role: AppRole) {
  return role === "admin" || role === "super_admin";
}

/** For pages: redirect to login when signed out, or to the suspended notice. */
export async function requireUser(next = "/account") {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (user.profile.status === "suspended") redirect("/suspended");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser("/admin");
  if (!isAdminRole(user.role)) redirect("/account?error=forbidden");
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireAdmin();
  if (user.role !== "super_admin") redirect("/admin?error=super_admin_required");
  return user;
}

/** For server actions / route handlers: throws instead of redirecting. */
export async function assertUser() {
  const user = await getSessionUser();
  if (!user) throw new AuthError("unauthenticated");
  if (user.profile.status === "suspended") throw new AuthError("suspended");
  return user;
}

export async function assertAdmin() {
  const user = await assertUser();
  if (!isAdminRole(user.role)) throw new AuthError("forbidden");
  return user;
}

export async function assertSuperAdmin() {
  const user = await assertAdmin();
  if (user.role !== "super_admin") throw new AuthError("forbidden");
  return user;
}
