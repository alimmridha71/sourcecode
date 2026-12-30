"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl, isSupabaseConfigured } from "@/lib/env";

const NOT_CONFIGURED = { error: "Accounts are not available yet: the store database (Supabase) is not configured." } as const;
import { mergeGuestCart } from "@/lib/commerce/cart";
import { rateLimit } from "@/lib/security/rate-limit";
import { isBlockedSignupEmail } from "@/lib/security/disposable-email";
import { clientIp } from "@/lib/security/request";
import { audit } from "@/lib/security/audit";
import { assertUser } from "@/lib/auth/session";
import { safeRedirectPath } from "@/lib/utils";
import { forgotSchema, loginSchema, passwordSchema, registerSchema, resetSchema, zodFieldErrors, type ActionState } from "@/lib/validation/schemas";

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = loginSchema.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: "Please check the form.", fieldErrors: zodFieldErrors(parsed.error) };
  const ip = await clientIp();
  if (!(await rateLimit("login", `${ip}:${parsed.data.email}`))) return { error: "Too many attempts. Please wait a few minutes." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.message.toLowerCase().includes("not confirmed")) return { error: "Please verify your email address first. Check your inbox." };
    return { error: "Invalid email or password." };
  }
  const { data: profile } = await createAdminClient().from("profiles").select("status").eq("id", data.user.id).single();
  if (profile?.status === "suspended") {
    await supabase.auth.signOut();
    return { error: "This account is suspended. Please contact support." };
  }
  await mergeGuestCart(data.user.id);
  await createAdminClient().rpc("claim_guest_orders", { p_user: data.user.id });
  redirect(safeRedirectPath(String(fd.get("next") ?? ""), "/account"));
}

export async function registerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = registerSchema.safeParse({ full_name: fd.get("full_name"), email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { error: "Please check the form.", fieldErrors: zodFieldErrors(parsed.error) };
  if (await isBlockedSignupEmail(parsed.data.email)) {
    return {
      error: "Temporary or disposable email addresses are not allowed. Please use a real email (e.g. Gmail or Outlook).",
      fieldErrors: { email: ["Temporary or disposable emails are not allowed."] },
    };
  }
  if (!(await rateLimit("register", await clientIp()))) return { error: "Too many sign-ups from this network. Try again later." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    // Only the display name is stored in metadata; roles are assigned server-side.
    options: { data: { full_name: parsed.data.full_name }, emailRedirectTo: `${appUrl()}/auth/callback?next=/account&welcome=1` },
  });
  if (error) {
    // Don't reveal whether the email already exists.
    if (!/already registered|exists/i.test(error.message)) return { error: "Could not create the account. Please try again." };
  }
  return { ok: true, message: "Check your email to verify your account, then log in." };
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function forgotPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED;
  const parsed = forgotSchema.safeParse({ email: fd.get("email") });
  if (!parsed.success) return { error: "Enter a valid email.", fieldErrors: zodFieldErrors(parsed.error) };
  if (!(await rateLimit("passwordReset", `${await clientIp()}:${parsed.data.email}`))) return { error: "Too many requests. Try again later." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${appUrl()}/auth/callback?next=/reset-password` });
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function resetPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = resetSchema.safeParse({ password: fd.get("password"), confirm: fd.get("confirm") });
  if (!parsed.success) return { error: "Please check the form.", fieldErrors: zodFieldErrors(parsed.error) };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: "Could not update the password. Try a different one." };
  await audit(data.user.id, "auth.password_reset", "user", data.user.id);
  redirect("/account?reset=1");
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  const current = String(fd.get("current") ?? "");
  const parsed = passwordSchema.safeParse(fd.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid password" };
  if (fd.get("password") !== fd.get("confirm")) return { error: "Passwords do not match." };
  const supabase = await createClient();
  const { error: reauth } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
  if (reauth) return { error: "Current password is incorrect." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: "Could not update the password." };
  await audit(user.id, "auth.password_changed", "user", user.id);
  return { ok: true, message: "Password updated." };
}

export async function googleLoginAction(fd: FormData) {
  const supabase = await createClient();
  const next = safeRedirectPath(String(fd.get("next") ?? ""), "/account");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${appUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/login?error=oauth");
  redirect(data.url);
}

export async function requestAccountDeletionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await assertUser();
  if (String(fd.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") return { error: 'Type "DELETE" to confirm.' };
  await createAdminClient().from("profiles").update({ deletion_requested_at: new Date().toISOString() }).eq("id", user.id);
  await audit(user.id, "account.deletion_requested", "user", user.id);
  return { ok: true, message: "Your deletion request was received. Our team will process it within 30 days; order records required by law are retained." };
}
