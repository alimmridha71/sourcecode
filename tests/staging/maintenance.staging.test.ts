import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

/**
 * REAL maintenance-job tests on the STAGING database (migration 9). Every job runs against staging
 * data seeded here, twice, to prove its effect and that a second run in the same period does nothing.
 * Emails go through the real sender; staging test accounts use @sourcehub.test, which Resend refuses
 * without a verified domain — the email log row (and its dedupe key) is what is checked.
 */
vi.mock("@/lib/data/settings", () => ({ getSettings: async () => ({ brand: { name: "SourceHub Staging" } }) }));
const { runJobs } = await import("@/lib/maintenance/runner");
const { maintenanceJobs, supabaseRunStore } = await import("@/lib/maintenance/jobs");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const customer = process.env.STAGING_CUSTOMER2_ID!;
const tag = `mt-${Date.now().toString(36)}`;
// A fixed "now" in the future gives this test its own run keys (so it never collides with the hourly cron).
const fakeNow = new Date(Date.UTC(2031, 0, 1 + (Date.now() % 300), 3, 17));
const ids: Record<string, string> = {};

beforeAll(async () => {
  const product = (await db.from("products").select("id").eq("slug", "demo-agency-html-template").single()).data!.id;
  // 1) an unpaid order older than 48 h (relative to fakeNow)
  const { data: o } = await db.from("orders").insert({ user_id: customer, customer_name: "MT", customer_email: process.env.STAGING_CUSTOMER2_EMAIL!, currency: "BDT", subtotal: 100, total: 100, payment_method: "bkash", idempotency_key: `${tag}-o` }).select("id").single();
  await db.from("order_items").insert({ order_id: o!.id, product_id: product, title: "MT", unit_price: 100, line_total: 100 });
  ids.order = o!.id;
  // 2) a lead quiet for > 30 days
  const { data: l } = await db.from("checkout_leads").insert({ session_key: `${tag}-lead`, name: "MT lead", phone: "01799999999", phone_key: "1799999999", total: 100, last_activity_at: new Date(fakeNow.getTime() - 40 * 86400000).toISOString() }).select("id").single();
  ids.lead = l!.id;
  // 3) a membership expiring within 3 days of fakeNow, and 4) one already expired
  const plan = (await db.from("membership_plans").select("id").eq("slug", "monthly").single()).data!.id;
  const { data: m1 } = await db.from("memberships").insert({ user_id: customer, plan_id: plan, status: "active", started_at: new Date().toISOString(), expires_at: new Date(fakeNow.getTime() + 2 * 86400000).toISOString() }).select("id").single();
  ids.expiring = m1!.id;
  const { data: m2 } = await db.from("memberships").insert({ user_id: customer, plan_id: plan, status: "active", started_at: new Date().toISOString(), expires_at: new Date(Date.now() - 86400000).toISOString() }).select("id").single();
  ids.expired = m2!.id;
});

// Remove everything this test seeded: an active membership would otherwise unlock downloads for the
// "customer without a purchase" account used by the R2 journey tests.
afterAll(async () => {
  await db.from("memberships").delete().in("id", [ids.expiring, ids.expired].filter(Boolean));
  if (ids.order) {
    await db.from("order_items").delete().eq("order_id", ids.order);
    await db.from("orders").delete().eq("id", ids.order);
  }
  if (ids.lead) await db.from("checkout_leads").delete().eq("id", ids.lead);
});

describe("REAL maintenance jobs on staging", () => {
  it("first run: every job succeeds and does its work", async () => {
    const out = await runJobs(maintenanceJobs(() => fakeNow), supabaseRunStore(), { now: () => fakeNow });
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
    const runs = (await db.from("maintenance_runs").select("job, status").like("run_key", `${fakeNow.toISOString().slice(0, 10)}%`)).data ?? [];
    expect(runs.length).toBeGreaterThanOrEqual(8);
  });

  it("second run in the same period: every job is skipped, nothing is sent twice", async () => {
    const out = await runJobs(maintenanceJobs(() => fakeNow), supabaseRunStore(), { now: () => fakeNow });
    for (const o of out) expect(o.status, o.job).toBe("skipped");
    const key = `membership_expiring:${ids.expiring}:${new Date(fakeNow.getTime() + 2 * 86400000).toISOString().slice(0, 10)}`;
    const { data } = await db.from("email_logs").select("id").eq("dedupe_key", key);
    expect(data).toHaveLength(1);
  });

  it("the reminder job itself is idempotent even when run again in a NEW period", async () => {
    const later = new Date(fakeNow.getTime() + 86400000); // next day: job runs again
    const out = await runJobs(maintenanceJobs(() => later).filter((j) => j.name === "membership_reminders"), supabaseRunStore(), { now: () => later });
    expect(out[0].status).toBe("ok");
    const key = `membership_expiring:${ids.expiring}:${new Date(fakeNow.getTime() + 2 * 86400000).toISOString().slice(0, 10)}`;
    expect((await db.from("email_logs").select("id").eq("dedupe_key", key)).data).toHaveLength(1);
  });
});
