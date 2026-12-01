import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

/**
 * REAL maintenance-job tests on the STAGING database (migration 9).
 *
 * Safety rules (an earlier version ran the jobs with a fake 2031 clock, which made "older than 48 h"
 * match every pending order on staging — those rows were audited and restored on 2026-12-01):
 * - Jobs always act on the REAL current time, exactly like the hourly Cron Trigger, so they can only
 *   change rows the real cron would change anyway.
 * - Only the run-key clock is moved (to a far-future hour), so these runs never collide with the cron's.
 * - Test rows are seeded relative to the real time, tagged "mt-…", and deleted in afterAll together with
 *   the far-future maintenance_runs rows and reminder logs.
 */
vi.mock("@/lib/data/settings", () => ({ getSettings: async () => ({ brand: { name: "SourceHub Staging" } }) }));
const { runJobs } = await import("@/lib/maintenance/runner");
const { maintenanceJobs, supabaseRunStore } = await import("@/lib/maintenance/jobs");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("irgwjoegfbrkjaulldsu")) throw new Error("staging only");

const DAY = 86_400_000;
const customer = process.env.STAGING_CUSTOMER2_ID!;
const tag = `mt-${Date.now().toString(36)}`;
const realNow = () => new Date();
// Run keys only: a unique far-future hour per test run.
const keyNow = new Date(Date.UTC(2035, 0, 1 + (Date.now() % 300), Date.now() % 24, 17));
const ids: Record<string, string> = {};
const expiringDate = new Date(Date.now() + 2 * DAY);
const reminderKey = () => `membership_expiring:${ids.expiring}:${expiringDate.toISOString().slice(0, 10)}`;

beforeAll(async () => {
  const product = (await db.from("products").select("id").eq("slug", "demo-agency-html-template").single()).data!.id;
  // 1) an unpaid order created 49 h ago (real time)
  const { data: o, error: oe } = await db
    .from("orders")
    .insert({ user_id: customer, customer_name: "MT", customer_email: process.env.STAGING_CUSTOMER2_EMAIL!, currency: "BDT", subtotal: 100, total: 100, payment_method: "bkash", idempotency_key: `${tag}-o`, created_at: new Date(Date.now() - 49 * 3600_000).toISOString() })
    .select("id")
    .single();
  if (oe) throw oe;
  await db.from("order_items").insert({ order_id: o!.id, product_id: product, title: "MT", unit_price: 100, line_total: 100 });
  ids.order = o!.id;
  // 2) a lead quiet for 40 days
  const { data: l } = await db.from("checkout_leads").insert({ session_key: `${tag}-lead`, name: "MT lead", phone: "01799999999", phone_key: "1799999999", total: 100, last_activity_at: new Date(Date.now() - 40 * DAY).toISOString() }).select("id").single();
  ids.lead = l!.id;
  // 3) a membership expiring in 2 days, and 4) one that expired yesterday
  const plan = (await db.from("membership_plans").select("id").eq("slug", "monthly").single()).data!.id;
  const { data: m1 } = await db.from("memberships").insert({ user_id: customer, plan_id: plan, status: "active", started_at: new Date().toISOString(), expires_at: expiringDate.toISOString() }).select("id").single();
  ids.expiring = m1!.id;
  const { data: m2 } = await db.from("memberships").insert({ user_id: customer, plan_id: plan, status: "active", started_at: new Date(Date.now() - 30 * DAY).toISOString(), expires_at: new Date(Date.now() - DAY).toISOString() }).select("id").single();
  ids.expired = m2!.id;
});

// Remove everything this test seeded. An active membership would otherwise unlock downloads for the
// "customer without a purchase" account used by the R2 journey tests.
afterAll(async () => {
  await db.from("memberships").delete().in("id", [ids.expiring, ids.expired].filter(Boolean));
  if (ids.order) {
    await db.from("order_items").delete().eq("order_id", ids.order);
    await db.from("orders").delete().eq("id", ids.order);
  }
  if (ids.lead) await db.from("checkout_leads").delete().eq("id", ids.lead);
  await db.from("maintenance_runs").delete().gte("run_key", "2035");
  if (ids.expiring) await db.from("email_logs").delete().eq("dedupe_key", reminderKey());
});

describe("REAL maintenance jobs on staging", () => {
  it("first run: every job succeeds and does its work on the seeded rows", async () => {
    const out = await runJobs(maintenanceJobs(realNow), supabaseRunStore(), { now: () => keyNow });
    const byJob = Object.fromEntries(out.map((o) => [o.job, o]));
    for (const o of out) expect(o.status, `${o.job}: ${o.error ?? ""}`).toBe("ok");
    expect(Number(byJob.cancel_stale_orders.details?.cancelled)).toBeGreaterThanOrEqual(1);
    expect(Number(byJob.stale_leads.details?.markedLost)).toBeGreaterThanOrEqual(1);
    expect(byJob.stale_leads.details?.purgeEnabled).toBe(false); // destructive purge is opt-in
    expect(Number(byJob.membership_reminders.details?.reminded)).toBeGreaterThanOrEqual(1);

    expect((await db.from("orders").select("status").eq("id", ids.order).single()).data?.status).toBe("cancelled");
    expect((await db.from("checkout_leads").select("status").eq("id", ids.lead).single()).data?.status).toBe("lost");
    expect((await db.from("memberships").select("status").eq("id", ids.expired).single()).data?.status).toBe("expired");
    expect((await db.from("memberships").select("status").eq("id", ids.expiring).single()).data?.status).toBe("active");
  });

  it("does not touch rows outside the rules: no order younger than 48 h is cancelled, no future timestamps", async () => {
    const young = await db.from("orders").select("id").eq("status", "cancelled").eq("admin_note", "auto-cancelled: unpaid 48h").gt("created_at", new Date(Date.now() - 48 * 3600_000).toISOString());
    expect(young.data).toHaveLength(0);
    const future = await db.from("orders").select("id").gt("cancelled_at", new Date(Date.now() + 3600_000).toISOString());
    expect(future.data).toHaveLength(0);
  });

  it("second run in the same period: every job is skipped, nothing is sent twice", async () => {
    const out = await runJobs(maintenanceJobs(realNow), supabaseRunStore(), { now: () => keyNow });
    for (const o of out) expect(o.status, o.job).toBe("skipped");
    expect((await db.from("email_logs").select("id").eq("dedupe_key", reminderKey())).data).toHaveLength(1);
  });

  it("the reminder job itself is idempotent even when run again in a NEW period", async () => {
    const nextDay = new Date(keyNow.getTime() + DAY);
    const out = await runJobs(maintenanceJobs(realNow).filter((j) => j.name === "membership_reminders"), supabaseRunStore(), { now: () => nextDay });
    expect(out[0].status).toBe("ok");
    expect((await db.from("email_logs").select("id").eq("dedupe_key", reminderKey())).data).toHaveLength(1);
  });
});
