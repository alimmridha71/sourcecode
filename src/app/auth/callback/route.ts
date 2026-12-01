import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { mergeGuestCart } from "@/lib/commerce/cart";
import { safeSend } from "@/lib/email/send";
import { appUrl } from "@/lib/env";
import { safeRedirectPath } from "@/lib/utils";

/** Handles email verification, password recovery and OAuth redirects from Supabase Auth. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const next = safeRedirectPath(sp.get("next"), "/account");
  const code = sp.get("code");
  const tokenHash = sp.get("token_hash");
  const type = sp.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;

  if (!ok) return NextResponse.redirect(new URL("/login?error=link_expired", appUrl()));

  const { data } = await supabase.auth.getUser();
  if (data.user) {
    await mergeGuestCart(data.user.id);
    await createAdminClient().rpc("claim_guest_orders", { p_user: data.user.id });
    if (type === "signup" || type === "email" || sp.get("welcome") === "1") {
      await safeSend(data.user.email, { template: "welcome", data: { name: (data.user.user_metadata?.full_name as string) || "there", url: `${appUrl()}/account` } }, `welcome:${data.user.id}`);
    }
  }
  return NextResponse.redirect(new URL(next, appUrl()));
}
