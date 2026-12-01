import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeSend, retryFailedEmails } from "@/lib/email/send";
import { appUrl, getServerEnv } from "@/lib/env";
import { formatDate } from "@/lib/utils";
import { dispatchLeadWebhooks } from "@/lib/commerce/leads-server";
import type { Job, RunRow, RunStore } from "@/lib/maintenance/runner";
import type { Json } from "@/types/database";

/** maintenance_runs-backed store (migration 9). */
export function supabaseRunStore(): RunStore {
  const db = createAdminClient();
  return {
    async get(job, runKey) {
      const { data } = await db.from("maintenance_runs").select("status, attempts, started_at").eq("job", job).eq("run_key", runKey).maybeSingle();
      return (data as RunRow | null) ?? null;
    },
    async insertRunning(job, runKey, now) {
      const { error } = await db.from("maintenance_runs").insert({ job, run_key: runKey, status: "running", attempts: 1, started_at: now.toISOString() });
      if (error?.code === "23505") return false;
      if (error) throw new Error(error.message);
      return true;
    },
    async restart(job, runKey, expectedAttempts, now) {
      const { data, error } = await db
        .from("maintenance_runs")
        .update({ status: "running", attempts: expectedAttempts + 1, started_at: now.toISOString(), finished_at: null, error: null })
        .eq("job", job)
        .eq("run_key", runKey)
        .eq("attempts", expectedAttempts)
        .select("id");
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) === 1;
    },
    async finish(job, runKey, status, details, error, now) {
      await db.from("maintenance_runs").update({ status, details: details as Json, error, finished_at: now.toISOString() }).eq("job", job).eq("run_key", runKey);
    },
  };
}

const DAY = 86400000;

/** Optional, destructive lead purge: off unless MAINTENANCE_PURGE_LEADS_DAYS is set (minimum 90). */
function leadPurgeDays() {
  const n = Number(process.env.MAINTENANCE_PURGE_LEADS_DAYS ?? 0);
  return Number.isFinite(n) && n >= 90 ? Math.floor(n) : 0;
}

export function maintenanceJobs(now: () => Date = () => new Date()): Job[] {
  const db = createAdminClient();
  return [
    {
      name: "expire_access",
      schedule: "hourly",
      // Memberships and time-limited entitlements past their expiry → expired. Idempotent.
      async run() {
        const { error } = await db.rpc("expire_stale_access");
        if (error) throw new Error(error.message);
        return { done: true };
      },
    },
    {
      name: "cancel_stale_orders",
      schedule: "hourly",
      // Unpaid orders older than 48 h → cancelled. A payment that arrives later goes to the review queue.
      async run() {
        const cutoff = new Date(now().getTime() - 2 * DAY).toISOString();
        const { data, error } = await db
          .from("orders")
          .update({ status: "cancelled", cancelled_at: now().toISOString(), admin_note: "auto-cancelled: unpaid 48h" })
          .eq("status", "pending")
          .lt("created_at", cutoff)
          .select("id");
        if (error) throw new Error(error.message);
        return { cancelled: data?.length ?? 0 };
      },
    },
    {
      name: "stale_leads",
      schedule: "daily",
      // Incomplete checkouts quiet for 30 days → "lost" (kept for reporting). Deleting old closed leads is opt-in.
      async run() {
        const cutoff = new Date(now().getTime() - 30 * DAY).toISOString();
        const { data, error } = await db.from("checkout_leads").update({ status: "lost" }).in("status", ["incomplete", "contacted"]).lt("last_activity_at", cutoff).select("id");
        if (error) throw new Error(error.message);
        let purged = 0;
        const days = leadPurgeDays();
        if (days) {
          const { data: del, error: delErr } = await db
            .from("checkout_leads")
            .delete()
            .in("status", ["converted", "lost"])
            .lt("created_at", new Date(now().getTime() - days * DAY).toISOString())
            .select("id");
          if (delErr) throw new Error(delErr.message);
          purged = del?.length ?? 0;
        }
        return { markedLost: data?.length ?? 0, purged, purgeEnabled: days > 0 };
      },
    },
    {
      name: "membership_reminders",
      schedule: "daily",
      // One reminder per membership per expiry date (email dedupe key), even if this runs more than once.
      async run() {
        const from = now().toISOString();
        const to = new Date(now().getTime() + 3 * DAY).toISOString();
        const { data, error } = await db
          .from("memberships")
          .select("id, expires_at, cancelled_at, membership_plans(name, slug), profiles(email, full_name)")
          .eq("status", "active")
          .gt("expires_at", from)
          .lte("expires_at", to);
        if (error) throw new Error(error.message);
        let reminded = 0;
        for (const m of data ?? []) {
          if (m.cancelled_at || !m.expires_at || !m.profiles?.email) continue;
          await safeSend(
            m.profiles.email,
            {
              template: "membership_expiring",
              data: { name: m.profiles.full_name ?? "there", plan: m.membership_plans?.name ?? "Membership", expires: formatDate(m.expires_at), url: `${appUrl()}/checkout?plan=${m.membership_plans?.slug ?? ""}` },
            },
            `membership_expiring:${m.id}:${m.expires_at.slice(0, 10)}`,
          );
          reminded++;
        }
        return { reminded };
      },
    },
    {
      name: "purge_rate_limits",
      schedule: "daily",
      // Expired rate-limit windows. (Download links are stateless signed tokens: nothing is stored, so nothing to purge.)
      async run() {
        const { data, error } = await db.rpc("purge_rate_limits");
        if (error) throw new Error(error.message);
        return { purged: Number(data ?? 0) };
      },
    },
    {
      name: "payment_review_digest",
      schedule: "daily",
      // Daily reminder to the admin while payments wait in the review queue (one email per day).
      async run() {
        const { count, error } = await db.from("payment_reviews").select("id", { count: "exact", head: true }).eq("status", "open");
        if (error) throw new Error(error.message);
        const open = count ?? 0;
        const to = getServerEnv().ADMIN_NOTIFICATION_EMAIL;
        if (open > 0 && to) {
          await safeSend(to, { template: "admin_payment_review_digest", data: { open, url: `${appUrl()}/admin/payments` } }, `payment_review_digest:${now().toISOString().slice(0, 10)}`);
        }
        return { open, alerted: open > 0 && Boolean(to) };
      },
    },
    {
      name: "retry_failed_emails",
      schedule: "hourly",
      async run() {
        // Small batches: every retry renders an email template, the most CPU-heavy work in these jobs.
        return { resent: await retryFailedEmails(5) };
      },
    },
    {
      name: "lead_webhooks",
      schedule: "hourly",
      async run() {
        return { sent: await dispatchLeadWebhooks(100) };
      },
    },
  ];
}

/** Final-failure alert: logged and emailed to the admin once per job and run key. */
export async function alertJobFailure(job: string, runKey: string, error: string) {
  console.error(`maintenance job ${job} gave up for ${runKey}: ${error}`);
  await safeSend(
    getServerEnv().ADMIN_NOTIFICATION_EMAIL,
    { template: "admin_maintenance_failure", data: { job, runKey, error: error.slice(0, 300), url: `${appUrl()}/admin` } },
    `maintenance_failure:${job}:${runKey}`,
  );
}
