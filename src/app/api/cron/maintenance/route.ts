import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqualStr } from "@/lib/security/compare";
import { isSupabaseConfigured } from "@/lib/env";
import { runJobs } from "@/lib/maintenance/runner";
import { alertJobFailure, maintenanceJobs, supabaseRunStore } from "@/lib/maintenance/jobs";

/**
 * Scheduled maintenance. Called every hour by the cron Worker (workers/cron), once per job
 * (`?job=<name>`), so every job gets its own request and CPU budget. Without `job`, all jobs run
 * (manual runs, external schedulers). Protected by CRON_SECRET (Authorization: Bearer <secret>).
 * Each job runs at most once per hour/day, failed jobs are retried on the next call (max 3 attempts),
 * and every run is recorded in maintenance_runs.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeEqualStr(auth, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "database not configured" }, { status: 503 });

  const only = req.nextUrl.searchParams.get("job");
  const all = maintenanceJobs();
  const jobs = only ? all.filter((j) => j.name === only) : all;
  if (only && jobs.length === 0) return NextResponse.json({ error: "unknown job" }, { status: 400 });

  const outcomes = await runJobs(jobs, supabaseRunStore(), { onFinalFailure: alertJobFailure });
  const failed = outcomes.filter((o) => o.status === "failed");
  console.log(`maintenance: ${outcomes.filter((o) => o.status === "ok").length} ok, ${failed.length} failed, ${outcomes.filter((o) => o.status === "skipped").length} skipped`);
  return NextResponse.json({ ok: failed.length === 0, outcomes }, { status: failed.length ? 500 : 200 });
}
