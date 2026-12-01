// SourceHub maintenance cron Worker.
//
// This is a tiny, separate Worker whose only job is the hourly Cron Trigger. It calls the app's protected
// POST /api/cron/maintenance through a Service Binding (APP). Nothing goes over the public internet, and
// the Worker has no public URL (workers_dev: false).
//
// Each job gets its own request (?job=<name>), run one after another. That gives every job its own
// CPU budget, so if one request is cut off, only that job is affected (the runner retries it next hour).
// When all jobs ran in a single request, the email-retry job used up the budget and the jobs after it
// never ran.
//
// Job logic, run tracking (maintenance_runs), retries and failure alerts all live in the app
// (src/lib/maintenance). This Worker only triggers them, so the app Worker keeps OpenNext's own entry.

/** Must match the job names in src/lib/maintenance/jobs.ts (checked by tests/unit/worker-entry.test.ts). */
export const JOBS = [
  "expire_access",
  "cancel_stale_orders",
  "stale_leads",
  "membership_reminders",
  "purge_rate_limits",
  "payment_review_digest",
  "retry_failed_emails",
  "lead_webhooks",
];

const cronWorker = {
  /** @param {ScheduledController} controller @param {{ APP: Fetcher, APP_URL: string, CRON_SECRET?: string }} env */
  async scheduled(controller, env) {
    if (!env.CRON_SECRET) {
      console.error("maintenance cron: CRON_SECRET is not set on the cron Worker; nothing was run");
      return;
    }
    const base = `${String(env.APP_URL).replace(/\/$/, "")}/api/cron/maintenance`;
    const summary = [];
    for (const job of JOBS) {
      try {
        const res = await env.APP.fetch(
          new Request(`${base}?job=${encodeURIComponent(job)}`, {
            method: "POST",
            headers: { authorization: `Bearer ${env.CRON_SECRET}`, "x-sourcehub-cron": controller.cron || "manual" },
          }),
        );
        const body = await res.json().catch(() => null);
        const status = body?.outcomes?.[0]?.status ?? `http ${res.status}`;
        summary.push(`${job}=${status}`);
        if (!res.ok) console.error(`maintenance cron: ${job} FAILED ${res.status}: ${JSON.stringify(body).slice(0, 500)}`);
      } catch (err) {
        summary.push(`${job}=error`);
        console.error(`maintenance cron: ${job} request failed`, err);
      }
    }
    console.log(`maintenance cron ${controller.cron}: ${summary.join(" ")}`);
  },

  // No public endpoint.
  async fetch() {
    return new Response("Not found", { status: 404 });
  },
};

export default cronWorker;
