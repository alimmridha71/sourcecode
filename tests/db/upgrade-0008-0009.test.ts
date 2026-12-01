import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applySqlFile, asUser, createTestDb, createUser } from "./pglite";

/**
 * The exact PRODUCTION upgrade path for the marketplace release:
 *   production today = migrations 1–7 + seed, with existing customers, paid orders and email logs
 *   → apply 0008 → apply 0009 (in that order, as `npm run db:migrate` does)
 *   → everything that existed is unchanged, and the new objects work with the right permissions
 *   → rollback 0009 then 0008 (newest first) keeps the data → both re-apply cleanly.
 * Runs on PGlite (a real Postgres) — never against a live database.
 */
const M8 = "20261130000008_security_hardening.sql";
const M9 = "20261201000009_email_and_maintenance.sql";
let db: PGlite;
let alice: string;
let admin: string;

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const product = async (slug: string) => (await one<{ id: string }>("select id from public.products where slug = $1", [slug])).id;

async function paidOrder(userId: string, email: string, slug: string) {
  const pid = await product(slug);
  const o = await one<{ id: string }>(
    `insert into public.orders (user_id, customer_name, customer_email, currency, subtotal, total, payment_method, idempotency_key)
     values ($1, 'Test', $2, 'BDT', 1800, 1800, 'sslcommerz', gen_random_uuid()::text) returning id`,
    [userId, email],
  );
  await db.query("insert into public.order_items (order_id, product_id, title, unit_price, line_total) values ($1, $2, 'Item', 1800, 1800)", [o.id, pid]);
  const p = await one<{ id: string }>("insert into public.payments (order_id, provider, amount, currency, status) values ($1, 'sslcommerz', 1800, 'BDT', 'pending') returning id", [o.id]);
  await db.query("select public.mark_order_paid($1, $2, $3, 1800, 'BDT')", [o.id, p.id, `TXN-${o.id}`]); // txn ids are unique per provider
  return o.id;
}

async function snapshot() {
  const q = async (sql: string) => JSON.stringify((await db.query(sql)).rows);
  return {
    orders: await q("select id, status, total from public.orders order by id"),
    payments: await q("select id, status, amount from public.payments order by id"),
    entitlements: await q("select id, user_id, product_id, status from public.entitlements order by id"),
    emails: await q("select id, to_email, template, status, provider_id, attempts from public.email_logs order by id"),
    profiles: await q("select id, email from public.profiles order by id"),
  };
}
let before: Awaited<ReturnType<typeof snapshot>>;

beforeAll(async () => {
  db = await createTestDb({ before: M8 }); // = production today
  alice = await createUser(db, "alice@example.com");
  admin = await createUser(db, "admin@example.com", { role: "admin" });
  await paidOrder(alice, "alice@example.com", "demo-shopnest-ecommerce");
  // Existing email log rows in every pre-0009 status.
  for (const s of ["queued", "sent", "failed", "skipped"]) {
    await db.query("insert into public.email_logs (to_email, template, subject, status, provider_id, attempts) values ('alice@example.com', 'welcome', 'Hi', $1, $2, 1)", [s, s === "sent" ? `re_${s}` : null]);
  }
  before = await snapshot();

  await applySqlFile(db, "supabase", "migrations", M8);
  await applySqlFile(db, "supabase", "migrations", M9);
});

describe("production upgrade 1–7 → 0008 → 0009", () => {
  it("keeps every existing row unchanged", async () => {
    expect(await snapshot()).toEqual(before);
  });

  it("adds the new objects: payment review queue, email dedupe/delivery columns, maintenance run log", async () => {
    const cols = (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'email_logs'")).rows.map((r) => r.column_name);
    expect(cols).toEqual(expect.arrayContaining(["dedupe_key", "delivered_at", "last_event", "last_event_at"]));
    for (const t of ["payment_reviews", "maintenance_runs"]) {
      expect((await one<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = $1", [t])).n, t).toBe(1);
    }
    // Existing rows get NULL dedupe keys, so the new unique index cannot conflict with old data.
    expect((await one<{ n: number }>("select count(*)::int n from public.email_logs where dedupe_key is not null")).n).toBe(0);
  });

  it("exactly-once email: a second row with the same dedupe key is rejected; delivery statuses are allowed", async () => {
    await db.query("insert into public.email_logs (to_email, template, subject, dedupe_key) values ('a@x.test', 'order_confirmation', 'S', 'order_confirmation:1')");
    await expect(db.query("insert into public.email_logs (to_email, template, subject, dedupe_key) values ('a@x.test', 'order_confirmation', 'S', 'order_confirmation:1')")).rejects.toThrow(/duplicate key|unique/);
    await db.query("update public.email_logs set status = 'delivered' where dedupe_key = 'order_confirmation:1'");
    await expect(db.query("update public.email_logs set status = 'nonsense' where dedupe_key = 'order_confirmation:1'")).rejects.toThrow(/check/);
  });

  it("maintenance_runs: one row per job and period; only admins can read it; customers and anon cannot write", async () => {
    await db.query("insert into public.maintenance_runs (job, run_key, status, attempts) values ('expire_access', '2026-12-01T05', 'ok', 1)");
    await expect(db.query("insert into public.maintenance_runs (job, run_key, status, attempts) values ('expire_access', '2026-12-01T05', 'ok', 1)")).rejects.toThrow(/duplicate key|unique/);
    await expect(db.query("insert into public.maintenance_runs (job, run_key, status) values ('Bad Job!', 'k', 'ok')")).rejects.toThrow(/check/);
    expect(await asUser(db, admin, async () => (await db.query("select * from public.maintenance_runs")).rows.length)).toBe(1);
    expect(await asUser(db, alice, async () => (await db.query("select * from public.maintenance_runs")).rows.length)).toBe(0);
    await expect(asUser(db, alice, () => db.query("insert into public.maintenance_runs (job, run_key, status) values ('x_job', 'k', 'ok')"))).rejects.toThrow();
    await expect(asUser(db, null, () => db.query("select * from public.maintenance_runs"))).rejects.toThrow(/permission/);
  });

  it("purge_rate_limits is callable by the service role only", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect((await one<{ ok: boolean }>("select has_function_privilege($1, 'public.purge_rate_limits(interval)', 'execute') ok", [role])).ok, role).toBe(false);
    }
    expect((await one<{ ok: boolean }>("select has_function_privilege('service_role', 'public.purge_rate_limits(interval)', 'execute') ok")).ok).toBe(true);
    await db.query("select public.purge_rate_limits(interval '1 day')");
  });

  it("existing customers keep their access and new purchases still work after both migrations", async () => {
    expect((await one<{ n: number }>("select count(*)::int n from public.entitlements where user_id = $1 and status = 'active'", [alice])).n).toBe(1);
    const bob = await createUser(db, "bob@example.com");
    await paidOrder(bob, "bob@example.com", "demo-agency-html-template");
    expect((await one<{ n: number }>("select count(*)::int n from public.entitlements where user_id = $1 and status = 'active'", [bob])).n).toBe(1);
  });
});

describe("rollback (0009 then 0008) and re-apply", () => {
  it("rolls back newest-first without losing orders, payments, entitlements or email logs; then both re-apply", async () => {
    const counts = async () => (await db.query("select (select count(*) from public.orders)::int o, (select count(*) from public.payments)::int p, (select count(*) from public.entitlements)::int e, (select count(*) from public.email_logs)::int m")).rows[0];
    const c0 = await counts();
    await applySqlFile(db, "supabase", "rollback", "20261201000009_email_and_maintenance.down.sql");
    await applySqlFile(db, "supabase", "rollback", "20261130000008_security_hardening.down.sql");
    expect(await counts()).toEqual(c0);
    // The delivered status from 0009 was folded back to 'sent' so the old check constraint holds.
    expect((await one<{ n: number }>("select count(*)::int n from public.email_logs where status = 'delivered'")).n).toBe(0);
    expect((await one<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = 'maintenance_runs'")).n).toBe(0);

    await applySqlFile(db, "supabase", "migrations", M8);
    await applySqlFile(db, "supabase", "migrations", M9);
    expect(await counts()).toEqual(c0);
    expect((await one<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = 'maintenance_runs'")).n).toBe(1);
  });
});
