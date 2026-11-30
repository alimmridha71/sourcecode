import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { applySqlFile, asUser, createTestDb, createUser } from "./pglite";

/**
 * Migration safety for 20261130000008_security_hardening.sql:
 * build the schema as it is in production today (migrations 1–7 + seed), create
 * existing customers, orders, refunds, reviews and entitlements with the OLD
 * functions, apply 0008, and check nothing existing changed and every journey works.
 * Then roll back and re-apply.
 */
const M8 = "20261130000008_security_hardening.sql";
let db: PGlite;
let alice: string;
let bob: string;
let admin: string;
const ids: Record<string, string> = {};

async function one<T>(sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows[0];
}
const product = async (slug: string) => (await one<{ id: string }>("select id from public.products where slug = $1", [slug])).id;

async function order(userId: string | null, email: string, total: number, pid: string, provider = "sslcommerz") {
  const o = await one<{ id: string }>(
    `insert into public.orders (user_id, customer_name, customer_email, customer_phone, currency, subtotal, total, payment_method, idempotency_key)
     values ($1, 'Test', $2, '01711111111', 'BDT', $3, $3, $4, gen_random_uuid()::text) returning id`,
    [userId, email, total, provider],
  );
  await db.query(`insert into public.order_items (order_id, product_id, title, unit_price, line_total) values ($1, $2, 'Item', $3, $3)`, [o.id, pid, total]);
  const p = await one<{ id: string }>(`insert into public.payments (order_id, provider, amount, currency, status) values ($1, $2, $3, 'BDT', 'pending') returning id`, [o.id, provider, total]);
  return { orderId: o.id, paymentId: p.id };
}

/** Everything that existed before the upgrade, row by row. */
async function snapshot() {
  const q = async (sql: string) => JSON.stringify((await db.query(sql)).rows);
  return {
    orders: await q("select id, status, total, paid_at is not null as paid from public.orders order by id"),
    payments: await q("select id, status, amount, refunded_amount from public.payments order by id"),
    entitlements: await q("select id, user_id, product_id, status from public.entitlements order by id"),
    licenses: await q("select id, status from public.licenses order by id"),
    invoices: await q("select id, order_id from public.invoices order by id"),
    reviews: await q("select id, product_id, user_id, status, rating, body, is_demo from public.reviews order by id"),
    profiles: await q("select id, email from public.profiles order by id"),
    roles: await q("select user_id, role from public.user_roles order by user_id"),
    products: await q("select id, rating_avg, review_count, sales_count from public.products order by id"),
  };
}
let before: Awaited<ReturnType<typeof snapshot>>;

beforeAll(async () => {
  db = await createTestDb({ before: M8 });
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  admin = await createUser(db, "admin@example.com", { role: "admin" });

  // Existing data created with the pre-0008 functions.
  const paid = await order(alice, "alice@example.com", 1800, await product("demo-shopnest-ecommerce"));
  await db.query("select public.mark_order_paid($1, $2, 'OLD1', 1800, 'BDT')", [paid.orderId, paid.paymentId]);
  ids.paidOrder = paid.orderId;

  const partial = await order(alice, "alice@example.com", 2000, await product("demo-nova-ui-kit"));
  await db.query("select public.mark_order_paid($1, $2, 'OLD2', 2000, 'BDT')", [partial.orderId, partial.paymentId]);
  await db.query("select public.mark_order_refunded($1, 500, $2, 'old partial')", [partial.orderId, admin]);
  ids.partialOrder = partial.orderId;

  const pending = await order(bob, "bob@example.com", 1800, await product("demo-restro-pos"), "bkash");
  ids.pendingOrder = pending.orderId;
  ids.pendingPayment = pending.paymentId;

  const cancelled = await order(bob, "bob@example.com", 1800, await product("demo-agency-html-template"), "stripe");
  await db.query("update public.orders set status = 'cancelled', cancelled_at = now() where id = $1", [cancelled.orderId]);
  ids.cancelledOrder = cancelled.orderId;
  ids.cancelledPayment = cancelled.paymentId;

  // An existing approved customer review (written under the old rules).
  const shopnest = await product("demo-shopnest-ecommerce");
  await asUser(db, alice, () => db.query("insert into public.reviews (product_id, user_id, reviewer_name, rating, body) values ($1, $2, 'Alice', 5, 'old review')", [shopnest, alice]));
  await db.query("update public.reviews set status = 'approved' where user_id = $1", [alice]);

  before = await snapshot();
  await applySqlFile(db, "supabase", "migrations", M8);
});

describe("upgrading an existing database to 0008", () => {
  it("leaves every existing order, payment, entitlement, license, invoice, review, customer and role untouched", async () => {
    expect(await snapshot()).toEqual(before);
  });

  it("existing customers still see their own data, and the public still sees approved reviews", async () => {
    await asUser(db, alice, async () => {
      expect((await db.query("select id from public.orders")).rows.length).toBe(2);
      expect((await db.query("select id from public.entitlements where status = 'active'")).rows.length).toBe(2);
    });
    await asUser(db, null, async () => {
      expect((await db.query("select id from public.reviews where body = 'old review'")).rows).toHaveLength(1);
    });
  });

  it("an existing pending order can still be paid once (entitlement created exactly once)", async () => {
    const r = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'NEW1', 1800, 'BDT') as r", [ids.pendingOrder, ids.pendingPayment]);
    expect(r.r.status).toBe("paid");
    const again = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'NEW1', 1800, 'BDT') as r", [ids.pendingOrder, ids.pendingPayment]);
    expect(again.r.status).toBe("already_paid");
    expect((await db.query("select id from public.entitlements where order_id = $1", [ids.pendingOrder])).rows).toHaveLength(1);
  });

  it("a payment arriving now for an order cancelled before the upgrade is held for review", async () => {
    const r = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'LATE', 1800, 'BDT') as r", [ids.cancelledOrder, ids.cancelledPayment]);
    expect(r.r).toMatchObject({ status: "needs_review", reason: "late_payment_cancelled_order" });
    expect((await db.query("select id from public.entitlements where order_id = $1", [ids.cancelledOrder])).rows).toHaveLength(0);
  });

  it("a partial refund made before the upgrade continues correctly", async () => {
    await expect(db.query("select public.mark_order_refunded($1, 1600, $2)", [ids.partialOrder, admin])).rejects.toThrow(/refund_exceeds_remaining/);
    const r = await one<{ r: { status: string } }>("select public.mark_order_refunded($1, 1500, $2, 'rest') as r", [ids.partialOrder, admin]);
    expect(r.r.status).toBe("refunded");
    expect((await one<{ status: string }>("select status from public.entitlements where order_id = $1", [ids.partialOrder])).status).toBe("revoked");
  });

  it("an existing approved review: the owner can edit the text (back to moderation) but not move it", async () => {
    await asUser(db, alice, async () => {
      const r = await db.query<{ status: string }>("update public.reviews set body = 'edited after upgrade' where user_id = $1 returning status", [alice]);
      expect(r.rows[0].status).toBe("pending");
      await expect(db.query("update public.reviews set product_id = $1 where user_id = $2", [await product("demo-restro-pos"), alice])).rejects.toThrow(/permission denied/);
    });
    // Admin moderation (service role) still works.
    await db.query("update public.reviews set status = 'approved', admin_response = 'Thanks!' where user_id = $1", [alice]);
    expect((await one<{ status: string }>("select status from public.reviews where user_id = $1", [alice])).status).toBe("approved");
  });

  it("a brand-new customer journey works end to end: buy → pay → review", async () => {
    const carol = await createUser(db, "carol@example.com");
    const pid = await product("demo-agency-html-template");
    const o = await order(carol, "carol@example.com", 1800, pid);
    expect((await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'C1', 1800, 'BDT') as r", [o.orderId, o.paymentId])).r.status).toBe("paid");
    await asUser(db, carol, async () => {
      const r = await db.query<{ status: string }>("insert into public.reviews (product_id, user_id, reviewer_name, rating, body) values ($1, $2, 'Carol', 4, 'nice template') returning status", [pid, carol]);
      expect(r.rows[0].status).toBe("pending");
    });
  });
});

describe("rollback and re-apply", () => {
  it("the down script restores the old functions without losing data, and 0008 can be applied again", async () => {
    const counts = async () => (await db.query("select (select count(*) from public.orders)::int o, (select count(*) from public.entitlements)::int e, (select count(*) from public.reviews)::int r, (select count(*) from public.payment_reviews)::int q")).rows[0];
    const beforeRollback = await counts();
    await applySqlFile(db, "supabase", "rollback", "20261130000008_security_hardening.down.sql");
    expect(await counts()).toEqual(beforeRollback); // payment_reviews kept as an audit trail

    // Old behaviour is back: mismatches raise instead of queueing; the wrapper is gone.
    const dave = await createUser(db, "dave@example.com");
    const o = await order(dave, "dave@example.com", 1800, await product("demo-shopnest-ecommerce"));
    await expect(db.query("select public.mark_order_paid($1, $2, 'D', 100, 'BDT')", [o.orderId, o.paymentId])).rejects.toThrow(/amount_mismatch/);
    expect((await one<{ n: number }>("select count(*)::int n from pg_proc where proname = 'mark_order_paid_unchecked'")).n).toBe(0);

    // Re-apply.
    await applySqlFile(db, "supabase", "migrations", M8);
    const r = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'D', 100, 'BDT') as r", [o.orderId, o.paymentId]);
    expect(r.r.status).toBe("needs_review");
    expect((await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'D', 1800, 'BDT') as r", [o.orderId, o.paymentId])).r.status).toBe("paid");
    expect((await db.query("select id from public.entitlements where order_id = $1", [o.orderId])).rows).toHaveLength(1);
  });
});
