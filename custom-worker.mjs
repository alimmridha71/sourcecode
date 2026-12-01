// Cloudflare Worker entry: the OpenNext app + a Cron Trigger handler for scheduled maintenance.
// wrangler.jsonc → "main": "custom-worker.mjs", "triggers": { "crons": [...] }.
// The cron handler calls the app's own protected route (/api/cron/maintenance) with CRON_SECRET,
// so all job logic, logging, retries and run tracking live in one place (src/lib/maintenance).
//
// The `scheduled` handler is attached to OpenNext's own exported handler object instead of wrapping it
// in a new object: the request path stays exactly what OpenNext ships (a wrapper object measurably raised
// per-request CPU on the Workers plan and caused "exceeded CPU time limit" errors on staging).
import handler from "./.open-next/worker.js";

/** @param {ScheduledController} controller @param {Record<string, string>} env @param {ExecutionContext} ctx */
handler.scheduled = async function scheduled(controller, env, ctx) {
  const base = (env.NEXT_PUBLIC_APP_URL || "https://localhost").replace(/\/$/, "");
  if (!env.CRON_SECRET) {
    console.error("scheduled maintenance skipped: CRON_SECRET is not set");
    return;
  }
  const req = new Request(`${base}/api/cron/maintenance`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.CRON_SECRET}`, "x-sourcehub-cron": controller.cron || "manual" },
  });
  ctx.waitUntil(
    handler.fetch(req, env, ctx).then(
      async (res) => {
        const text = (await res.text()).slice(0, 2000);
        if (res.ok) console.log(`scheduled maintenance ${res.status}: ${text}`);
        else console.error(`scheduled maintenance FAILED ${res.status}: ${text}`);
      },
      (err) => console.error("scheduled maintenance threw", err),
    ),
  );
};

export default handler;

// Durable Object classes exported by the OpenNext build (must stay exported from the entry).
export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
