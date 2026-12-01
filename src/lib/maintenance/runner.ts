/**
 * Scheduled-maintenance runner. Pure logic with an injected store, so it can be unit-tested.
 *
 * Guarantees:
 *  - each job runs at most once per run key (UTC hour for hourly jobs, UTC day for daily jobs);
 *  - a run that is in progress elsewhere is not started twice (stale "running" claims expire after 30 min);
 *  - a failed run is retried on the next trigger, up to MAX_ATTEMPTS per run key;
 *  - after the last failed attempt the admin is alerted once (the alert itself is deduplicated);
 *  - one job failing never stops the others.
 */
export type JobResult = Record<string, number | string | boolean>;
export type Job = { name: string; schedule: "hourly" | "daily"; run: () => Promise<JobResult> };

export type RunRow = { status: "running" | "ok" | "failed" | "skipped"; attempts: number; started_at: string };
export interface RunStore {
  get(job: string, runKey: string): Promise<RunRow | null>;
  /** Insert a new running row. Returns false if one already exists (lost the race). */
  insertRunning(job: string, runKey: string, now: Date): Promise<boolean>;
  /** Move an existing row to running if it still has `expectedAttempts` (optimistic lock). */
  restart(job: string, runKey: string, expectedAttempts: number, now: Date): Promise<boolean>;
  finish(job: string, runKey: string, status: "ok" | "failed", details: JobResult, error: string | null, now: Date): Promise<void>;
}

export const MAX_ATTEMPTS = 3;
export const STALE_RUNNING_MS = 30 * 60 * 1000;

export function runKeyFor(schedule: Job["schedule"], now: Date) {
  const iso = now.toISOString();
  return schedule === "daily" ? iso.slice(0, 10) : iso.slice(0, 13);
}

export type JobOutcome = { job: string; runKey: string; status: "ok" | "failed" | "skipped"; reason?: string; attempt?: number; details?: JobResult; error?: string };

export async function runJobs(
  jobs: Job[],
  store: RunStore,
  opts: { now?: () => Date; onFinalFailure?: (job: string, runKey: string, error: string) => Promise<void> } = {},
): Promise<JobOutcome[]> {
  const now = opts.now ?? (() => new Date());
  const outcomes: JobOutcome[] = [];
  for (const job of jobs) {
    const runKey = runKeyFor(job.schedule, now());
    let attempt = 1;
    try {
      const row = await store.get(job.name, runKey);
      if (row?.status === "ok" || row?.status === "skipped") {
        outcomes.push({ job: job.name, runKey, status: "skipped", reason: "already done" });
        continue;
      }
      if (row?.status === "running" && now().getTime() - new Date(row.started_at).getTime() < STALE_RUNNING_MS) {
        outcomes.push({ job: job.name, runKey, status: "skipped", reason: "running elsewhere" });
        continue;
      }
      if (row?.status === "failed" && row.attempts >= MAX_ATTEMPTS) {
        outcomes.push({ job: job.name, runKey, status: "skipped", reason: "gave up after max attempts" });
        continue;
      }
      const claimed = row ? await store.restart(job.name, runKey, row.attempts, now()) : await store.insertRunning(job.name, runKey, now());
      if (!claimed) {
        outcomes.push({ job: job.name, runKey, status: "skipped", reason: "claimed elsewhere" });
        continue;
      }
      attempt = (row?.attempts ?? 0) + 1;
    } catch (e) {
      outcomes.push({ job: job.name, runKey, status: "failed", error: `claim failed: ${e instanceof Error ? e.message : String(e)}` });
      continue;
    }

    try {
      const details = await job.run();
      await store.finish(job.name, runKey, "ok", details, null, now());
      outcomes.push({ job: job.name, runKey, status: "ok", attempt, details });
    } catch (e) {
      const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      console.error(`maintenance job ${job.name} failed (attempt ${attempt}/${MAX_ATTEMPTS})`, error);
      await store.finish(job.name, runKey, "failed", {}, error, now()).catch(() => undefined);
      outcomes.push({ job: job.name, runKey, status: "failed", attempt, error });
      if (attempt >= MAX_ATTEMPTS && opts.onFinalFailure) await opts.onFinalFailure(job.name, runKey, error).catch(() => undefined);
    }
  }
  return outcomes;
}
