import { describe, expect, it, vi } from "vitest";
import { MAX_ATTEMPTS, runJobs, runKeyFor, STALE_RUNNING_MS, type Job, type RunRow, type RunStore } from "@/lib/maintenance/runner";

/** In-memory maintenance_runs table with the same unique (job, run_key) rule as the database. */
function memoryStore() {
  const rows = new Map<string, RunRow & { details?: unknown; error?: string | null }>();
  const k = (j: string, r: string) => `${j}|${r}`;
  const store: RunStore = {
    async get(j, r) {
      return rows.get(k(j, r)) ?? null;
    },
    async insertRunning(j, r, now) {
      if (rows.has(k(j, r))) return false;
      rows.set(k(j, r), { status: "running", attempts: 1, started_at: now.toISOString() });
      return true;
    },
    async restart(j, r, expected, now) {
      const row = rows.get(k(j, r));
      if (!row || row.attempts !== expected) return false;
      rows.set(k(j, r), { ...row, status: "running", attempts: expected + 1, started_at: now.toISOString() });
      return true;
    },
    async finish(j, r, status, details, error) {
      const row = rows.get(k(j, r))!;
      rows.set(k(j, r), { ...row, status, details, error });
    },
  };
  return { store, rows };
}
const at = (iso: string) => () => new Date(iso);
const job = (name: string, run: Job["run"], schedule: Job["schedule"] = "daily"): Job => ({ name, schedule, run });

describe("maintenance runner", () => {
  it("run keys: hourly = UTC hour, daily = UTC day", () => {
    const d = new Date("2026-12-01T05:47:00Z");
    expect(runKeyFor("hourly", d)).toBe("2026-12-01T05");
    expect(runKeyFor("daily", d)).toBe("2026-12-01");
  });

  it("runs each job once per run key (a second trigger in the same day does nothing)", async () => {
    const { store } = memoryStore();
    const run = vi.fn(async () => ({ n: 1 }));
    const first = await runJobs([job("reminders", run)], store, { now: at("2026-12-01T01:17:00Z") });
    const second = await runJobs([job("reminders", run)], store, { now: at("2026-12-01T02:17:00Z") });
    expect(first[0].status).toBe("ok");
    expect(second[0]).toMatchObject({ status: "skipped", reason: "already done" });
    expect(run).toHaveBeenCalledTimes(1);
    // next day runs again
    await runJobs([job("reminders", run)], store, { now: at("2026-12-02T00:17:00Z") });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("a failed job is retried on the next trigger, up to 3 attempts, then alerts the admin once", async () => {
    const { store, rows } = memoryStore();
    const run = vi.fn(async () => {
      throw new Error("db down");
    });
    const alert = vi.fn(async () => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (let h = 1; h <= 5; h++) await runJobs([job("digest", run)], store, { now: at(`2026-12-01T0${h}:17:00Z`), onFinalFailure: alert });
    expect(run).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith("digest", "2026-12-01", "db down");
    expect(rows.get("digest|2026-12-01")).toMatchObject({ status: "failed", attempts: 3 });
  });

  it("recovers after a failure (second attempt succeeds)", async () => {
    const { store, rows } = memoryStore();
    let calls = 0;
    const run = async () => {
      calls++;
      if (calls === 1) throw new Error("timeout");
      return { ok: true };
    };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await runJobs([job("emails", run)], store, { now: at("2026-12-01T01:17:00Z") });
    await runJobs([job("emails", run)], store, { now: at("2026-12-01T02:17:00Z") });
    expect(rows.get("emails|2026-12-01")).toMatchObject({ status: "ok", attempts: 2 });
  });

  it("does not start a job that is running elsewhere; takes over a stale claim", async () => {
    const { store, rows } = memoryStore();
    rows.set("expire|2026-12-01T05", { status: "running", attempts: 1, started_at: "2026-12-01T05:17:00Z" });
    const run = vi.fn(async () => ({}));
    const busy = await runJobs([job("expire", run, "hourly")], store, { now: at("2026-12-01T05:20:00Z") });
    expect(busy[0]).toMatchObject({ status: "skipped", reason: "running elsewhere" });
    const later = new Date(new Date("2026-12-01T05:17:00Z").getTime() + STALE_RUNNING_MS + 1000).toISOString();
    const takeover = await runJobs([job("expire", run, "hourly")], store, { now: at(later) });
    expect(takeover[0].status).toBe("ok");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("two triggers at the same moment: only one runs the job", async () => {
    const { store } = memoryStore();
    const run = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return {};
    });
    const now = at("2026-12-01T03:17:00Z");
    const [a, b] = await Promise.all([runJobs([job("j", run)], store, { now }), runJobs([job("j", run)], store, { now })]);
    expect(run).toHaveBeenCalledTimes(1);
    expect([a[0].status, b[0].status].sort()).toEqual(["ok", "skipped"]);
  });

  it("one failing job never stops the others", async () => {
    const { store } = memoryStore();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const out = await runJobs(
      [job("a", async () => { throw new Error("x"); }), job("b", async () => ({ done: true }))],
      store,
      { now: at("2026-12-01T03:17:00Z") },
    );
    expect(out.map((o) => o.status)).toEqual(["failed", "ok"]);
  });
});
