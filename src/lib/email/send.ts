import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { renderTemplate, type EmailTemplate } from "@/emails/templates";
import { getServerEnv, integrationStatus } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import type { Json } from "@/types/database";

const MAX_ATTEMPTS = 3;

async function deliver(to: string, subject: string, html: string) {
  const env = getServerEnv();
  const resend = new Resend(env.RESEND_API_KEY!);
  const { data, error } = await resend.emails.send({ from: env.EMAIL_FROM!, to, subject, html });
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

/**
 * Sends a transactional email and logs it in email_logs. When Resend isn't
 * configured the email is logged as "skipped" (never silently dropped).
 */
export async function sendEmail(to: string, tpl: EmailTemplate) {
  const settings = await getSettings();
  const { subject, element } = renderTemplate(tpl, settings.brand.name);
  const db = createAdminClient();
  const { data: log } = await db
    .from("email_logs")
    .insert({ to_email: to, template: tpl.template, subject, payload: tpl.data as unknown as Json, status: "queued" })
    .select("id")
    .single();

  if (!integrationStatus().email) {
    if (log) await db.from("email_logs").update({ status: "skipped", error: "Resend not configured" }).eq("id", log.id);
    return { ok: false, skipped: true };
  }

  const html = await render(element);
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const id = await deliver(to, subject, html);
      if (log) await db.from("email_logs").update({ status: "sent", provider_id: id, attempts: attempt, last_attempt_at: new Date().toISOString(), error: null }).eq("id", log.id);
      return { ok: true };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
  if (log) await db.from("email_logs").update({ status: "failed", attempts: MAX_ATTEMPTS, error: lastError, last_attempt_at: new Date().toISOString() }).eq("id", log.id);
  return { ok: false };
}

/** Re-sends failed emails (admin action). */
export async function retryFailedEmails(limit = 20) {
  if (!integrationStatus().email) return 0;
  const db = createAdminClient();
  const { data } = await db.from("email_logs").select("*").eq("status", "failed").order("created_at").limit(limit);
  let sent = 0;
  for (const row of data ?? []) {
    const res = await sendEmail(row.to_email, { template: row.template, data: row.payload } as EmailTemplate);
    if (res.ok) {
      sent++;
      await db.from("email_logs").update({ status: "skipped", error: "Superseded by retry" }).eq("id", row.id);
    }
  }
  return sent;
}

/** Fire-and-forget helper that never breaks the calling flow. */
export async function safeSend(to: string | null | undefined, tpl: EmailTemplate) {
  if (!to) return;
  try {
    await sendEmail(to, tpl);
  } catch (err) {
    console.error("email send failed", tpl.template, err);
  }
}
