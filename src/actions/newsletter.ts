"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { emailSchema, type ActionState } from "@/lib/validation/schemas";

export async function subscribeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  if (String(fd.get("website") ?? "")) return { ok: true, message: "Thanks for subscribing!" }; // honeypot
  const parsed = emailSchema.safeParse(fd.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  if (!(await rateLimit("newsletter", await clientIp()))) return { error: "Too many requests. Try again later." };
  const { error } = await createAdminClient()
    .from("newsletter_subscribers")
    .upsert({ email: parsed.data, status: "subscribed", source: "homepage", unsubscribed_at: null }, { onConflict: "email" });
  if (error) return { error: "Could not subscribe right now." };
  return { ok: true, message: "Thanks for subscribing!" };
}
