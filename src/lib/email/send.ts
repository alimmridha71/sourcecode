import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { renderTemplate, type EmailTemplate } from "@/emails/templates";
import { getServerEnv, integrationStatus } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import type { Json } from "@/types/database";

const MAX_ATTEMPTS = 3;

/**
 * EMAIL_FROM must be "Name <address@domain>" or "address@domain". Returns the domain, or null if invalid.
 * Pure — exported for tests.
 */
export function senderDomain(from: string | undefined | null): string | null {
  if (!from) return null;
  const m = /^(?:[^<>@\r\n]{1,80}\s)?<?([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)>?$/.exec(from.trim());
  if (!m) return null;
  const domain = m[2].toLowerCase();
  // Resend refuses public mailbox providers as senders; they also fail SPF/DKIM.
  if (/^(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|proton(mail)?)\.[a-z.]+$/.test(domain)) return null;
  return domain;
}

async function deliver(to: string, subject: string, html: string, idempotencyKey?: string) {
  const env = getServerEnv();
  const resend = new Resend(env.RESEND_API_KEY!);
  const { data, error } = await resend.emails.send(
    { from: env.EMAIL_FROM!, to, subject, html },
    idempotencyKey ? { idempotencyKey: idempotencyKey.slice(0, 256) } : undefined,
  );
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

type LogRow = { id: string; to_email: string; template: string; payload: unknown; status: string; attempts: number; dedupe_key: string | null };

/** Tries to deliver one logged email, updating the SAME log row (attempts, status, error). */
async function attempt(row: Pick<LogRow, "id" | "to_email" | "attempts" | "dedupe_key">, tpl: EmailTemplate) {
  const db = createAdminClient();
  const settings = await getSettings();
  const { subject, element } = renderTemplate(tpl, settings.brand.name);
  if (!integrationStatus().email) {
    await db.from("email_logs").update({ status: "skipped", error: "Resend not configured" }).eq("id", row.id);
    return { ok: false, skipped: true };
  }
  if (!senderDomain(getServerEnv().EMAIL_FROM)) {
    await db.from("email_logs").update({ status: "failed", error: "EMAIL_FROM is not a valid sender on your own domain" }).eq("id", row.id);
    return { ok: false };
  }
  const html = await render(element);
  let lastError = "";
  let attempts = row.attempts;
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    attempts++;
    try {
      // Resend's idempotency key makes a retry after a network timeout safe as well.
      const id = await deliver(row.to_email, subject, html, row.dedupe_key ?? row.id);
      await db.from("email_logs").update({ status: "sent", provider_id: id, attempts, last_attempt_at: new Date().toISOString(), error: null }).eq("id", row.id);
      return { ok: true };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (i < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 300 * i));
    }
  }
  await db.from("email_logs").update({ status: "failed", attempts, error: lastError.slice(0, 500), last_attempt_at: new Date().toISOString() }).eq("id", row.id);
  return { ok: false };
}

/**
 * Sends a transactional email and logs it in email_logs.
 * - `dedupeKey` (e.g. "payment_confirmation:<order id>") makes it exactly-once: a second call with the
 *   same key is refused by the database and nothing is sent again (a failed earlier attempt is retried).
 * - When Resend isn't configured the email is logged as "skipped" (never silently dropped).
 */
export async function sendEmail(to: string, tpl: EmailTemplate, opts: { dedupeKey?: string } = {}) {
  const settings = await getSettings();
  const { subject } = renderTemplate(tpl, settings.brand.name);
  const db = createAdminClient();
  const dedupe = opts.dedupeKey?.slice(0, 200) ?? null;
  const { data: log, error } = await db
    .from("email_logs")
    .insert({ to_email: to, template: tpl.template, subject, payload: tpl.data as unknown as Json, status: "queued", dedupe_key: dedupe })
    .select("id, to_email, attempts, dedupe_key")
    .single();
  if (error?.code === "23505" && dedupe) {
    // Already queued/sent for this event. Only a failed earlier attempt is retried.
    const { data: prev } = await db.from("email_logs").select("id, to_email, attempts, dedupe_key, status").eq("dedupe_key", dedupe).maybeSingle();
    if (prev && prev.status === "failed") return attempt(prev, tpl);
    return { ok: true, duplicate: true };
  }
  if (!log) return { ok: false };
  return attempt(log, tpl);
}

/** Re-sends failed emails in place (admin action / scheduled job). */
export async function retryFailedEmails(limit = 20) {
  if (!integrationStatus().email) return 0;
  const db = createAdminClient();
  const { data } = await db.from("email_logs").select("id, to_email, template, payload, attempts, dedupe_key").eq("status", "failed").lt("attempts", 9).order("created_at").limit(limit);
  let sent = 0;
  for (const row of data ?? []) {
    const res = await attempt(row, { template: row.template, data: row.payload } as EmailTemplate);
    if (res.ok) sent++;
  }
  return sent;
}

/** Checks the email setup with Resend: API key works, sender is valid and its domain is verified. */
export async function checkEmailSetup(): Promise<{ ok: boolean; problems: string[]; domain: string | null }> {
  const env = getServerEnv();
  const problems: string[] = [];
  const domain = senderDomain(env.EMAIL_FROM);
  if (!env.RESEND_API_KEY) problems.push("RESEND_API_KEY is not set");
  if (!env.EMAIL_FROM) problems.push("EMAIL_FROM is not set");
  else if (!domain) problems.push("EMAIL_FROM must be an address on your own domain, e.g. SourceHub <orders@yourdomain.com>");
  if (!env.ADMIN_NOTIFICATION_EMAIL) problems.push("ADMIN_NOTIFICATION_EMAIL is not set (admin alerts will not be sent)");
  if (env.RESEND_API_KEY && domain) {
    try {
      const { data, error } = await new Resend(env.RESEND_API_KEY).domains.list();
      if (error) problems.push(`Resend API error: ${error.message}`);
      else {
        const list = (data as unknown as { data?: { name: string; status: string }[] })?.data ?? [];
        const d = list.find((x) => x.name === domain);
        if (!d) problems.push(`sender domain ${domain} is not added in Resend`);
        else if (d.status !== "verified") problems.push(`sender domain ${domain} is "${d.status}" in Resend (needs "verified": add the DNS records)`);
      }
    } catch (e) {
      problems.push(`could not reach Resend: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { ok: problems.length === 0, problems, domain };
}

/** Fire-and-forget helper that never breaks the calling flow. */
export async function safeSend(to: string | null | undefined, tpl: EmailTemplate, dedupeKey?: string) {
  if (!to) return;
  try {
    await sendEmail(to, tpl, { dedupeKey });
  } catch (err) {
    console.error("email send failed", tpl.template, err);
  }
}
