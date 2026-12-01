import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * Guards the Worker layout.
 *
 * On staging (2026-12-01), every custom entry around OpenNext's handler raised per-request CPU and caused
 * "Worker exceeded CPU time limit" (Error 1102):
 * - a wrapper object: about 1 in 3 requests failed;
 * - `scheduled` attached to the handler: 3 in 30 failed.
 *
 * In interleaved A/B runs on the same build, OpenNext's own entry served 30/30.
 *
 * So the app Worker runs OpenNext's entry unchanged. The hourly Cron Trigger lives in a separate tiny
 * Worker (workers/cron), which calls the app through a Service Binding, one request per job.
 */
vi.mock("@/lib/data/settings", () => ({ getSettings: async () => ({ brand: { name: "x" } }) }));

const strip = (s: string) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
const app = strip(readFileSync("wrangler.jsonc", "utf8"));
const cronCfg = strip(readFileSync("workers/cron/wrangler.jsonc", "utf8"));
const cronSrc = strip(readFileSync("workers/cron/index.mjs", "utf8"));

describe("app Worker", () => {
  it("uses OpenNext's own entry (no custom wrapper)", () => {
    expect(app).toMatch(/"main":\s*"\.open-next\/worker\.js"/);
    expect(existsSync("custom-worker.mjs")).toBe(false);
  });

  it("has no Cron Trigger of its own, in production or staging", () => {
    expect(app.match(/"crons":\s*\[\s*\]/g)).toHaveLength(2);
    expect(app).not.toMatch(/"crons":\s*\[\s*"/);
  });
});

describe("maintenance cron Worker (workers/cron)", () => {
  it("runs hourly at :17 for production and staging, with no public URL", () => {
    expect(cronCfg.match(/"crons":\s*\[\s*"17 \* \* \* \*"\s*\]/g)).toHaveLength(2);
    expect(cronCfg.match(/"workers_dev":\s*false/g)).toHaveLength(2);
  });

  it("is bound to the right app Worker per environment", () => {
    expect(cronCfg).toMatch(/"name":\s*"sourcehub-cron"[\s\S]*"service":\s*"sourcehub"\s*\}/);
    expect(cronCfg).toMatch(/"name":\s*"sourcehub-cron-staging"[\s\S]*"service":\s*"sourcehub-staging"/);
    expect(cronCfg).toMatch(/"APP_URL":\s*"https:\/\/sourcehub-staging\.flixbangla\.workers\.dev"/);
  });

  it("calls the protected maintenance route with the secret, and never without it", () => {
    expect(cronSrc).toMatch(/if \(!env\.CRON_SECRET\)/);
    expect(cronSrc).toMatch(/\/api\/cron\/maintenance/);
    expect(cronSrc).toMatch(/Bearer \$\{env\.CRON_SECRET\}/);
    expect(cronSrc).toMatch(/env\.APP\.fetch\(/);
  });

  it("knows exactly the app's jobs, in the app's order", async () => {
    const { maintenanceJobs } = await import("@/lib/maintenance/jobs");
    const { JOBS } = await import("../../workers/cron/index.mjs");
    expect(JOBS).toEqual(maintenanceJobs().map((j) => j.name));
  });

  it("the GitHub Actions production scheduler runs the same jobs, hourly, per job, and is off until configured", async () => {
    const { maintenanceJobs } = await import("@/lib/maintenance/jobs");
    const wf = readFileSync(".github/workflows/maintenance.yml", "utf8");
    const jobs = /JOBS="([a-z_ ]+)"/.exec(wf)?.[1].split(" ");
    expect(jobs).toEqual(maintenanceJobs().map((j) => j.name));
    expect(wf).toMatch(/cron: "17 \* \* \* \*"/);
    expect(wf).toMatch(/api\/cron\/maintenance\?job=\$job/);
    expect(wf).toMatch(/if \[ -z "\$CRON_SECRET" \] \|\| \[ -z "\$APP_URL" \]; then[\s\S]*exit 0/);
    expect(wf).toMatch(/permissions:\s*\n\s*contents: read/);
    const { parse } = await import("yaml");
    expect(parse(wf).on.schedule[0].cron).toBe("17 * * * *");
  });

  it("scheduled: one POST per job through the binding, in order; a failing job does not stop the rest", async () => {
    const mod = await import("../../workers/cron/index.mjs");
    const calls: Request[] = [];
    const env = {
      APP_URL: "https://app.example/",
      CRON_SECRET: "test-secret",
      APP: {
        fetch: async (r: Request) => {
          calls.push(r);
          if (r.url.endsWith("job=stale_leads")) throw new Error("boom");
          return Response.json({ outcomes: [{ status: "ok" }] });
        },
      },
    };
    await mod.default.scheduled({ cron: "17 * * * *" }, env);
    expect(calls.map((c) => new URL(c.url).searchParams.get("job"))).toEqual(mod.JOBS);
    for (const c of calls) {
      expect(c.method).toBe("POST");
      expect(c.url.startsWith("https://app.example/api/cron/maintenance?job=")).toBe(true);
      expect(c.headers.get("authorization")).toBe("Bearer test-secret");
    }

    const none: Request[] = [];
    await mod.default.scheduled({ cron: "x" }, { ...env, CRON_SECRET: undefined, APP: { fetch: async (r: Request) => (none.push(r), new Response()) } });
    expect(none).toHaveLength(0);
    expect((await mod.default.fetch()).status).toBe(404);
  });
});
