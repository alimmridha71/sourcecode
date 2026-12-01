import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, createUser } from "./pglite";
import { APPLY_SQL, CONFLICT_SQL, DEMO_FILE_KEYS_SQL, REPORT_SQL } from "../../scripts/launch-cleanup.mjs";

/**
 * scripts/launch-cleanup.mjs on a real Postgres (PGlite) with migrations 1–9 + seed:
 * demo catalogue, test accounts with orders and access, and a REAL customer who must be kept untouched.
 */
let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
let real: string;
let realProduct: string;

async function paidOrder(userId: string, email: string, productId: string) {
  const o = await one<{ id: string }>(
    `insert into public.orders (user_id, customer_name, customer_email, currency, subtotal, total, payment_method, idempotency_key)
     values ($1, 'X', $2, 'BDT', 100, 100, 'bkash', gen_random_uuid()::text) returning id`,
    [userId, email],
  );
  await db.query("insert into public.order_items (order_id, product_id, title, unit_price, line_total) values ($1, $2, 'Item', 100, 100)", [o.id, productId]);
  const p = await one<{ id: string }>("insert into public.payments (order_id, provider, amount, currency, status) values ($1, 'bkash', 100, 'BDT', 'pending') returning id", [o.id]);
  await db.query("select public.mark_order_paid($1, $2, $3, 100, 'BDT')", [o.id, p.id, `T-${o.id}`]);
  return o.id;
}

beforeAll(async () => {
  db = await createTestDb();
  const demo = (await one<{ id: string }>("select id from public.products where is_demo limit 1")).id;
  await db.query("insert into public.product_files (product_id, storage_key, file_name, file_ext, file_size) values ($1, 'products/demo/test.zip', 'test.zip', 'zip', 10)", [demo]);
  // A real (non-demo) product and a real customer who bought it.
  realProduct = (
    await one<{ id: string }>(
      "insert into public.products (slug, title, regular_price, status, is_demo) values ('real-product', 'Real Product', 100, 'published', false) returning id",
    )
  ).id;
  real = await createUser(db, "real.customer@gmail.com");
  await paidOrder(real, "real.customer@gmail.com", realProduct);
  // Test accounts with orders and access to demo products.
  const t1 = await createUser(db, "customer.test@sourcehub.test");
  await createUser(db, "admin.test@sourcehub.test", { role: "super_admin" });
  await paidOrder(t1, "customer.test@sourcehub.test", demo);
  await db.query("insert into public.coupons (code, type, value) values ('WELCOME10', 'percentage', 10)");
});

describe("launch cleanup", () => {
  it("dry-run report counts demo/test data and what is kept", async () => {
    const r = await one<Record<string, number>>(REPORT_SQL);
    expect(r.demo_products).toBeGreaterThan(0);
    expect(r.demo_reviews).toBeGreaterThan(0);
    expect(r.test_orders).toBe(1);
    expect(r.test_accounts).toBe(2);
    expect(r.test_coupons).toBe(1);
    expect(r.real_products_kept).toBe(1);
    expect(r.real_orders_kept).toBe(1);
    expect(r.real_accounts_kept).toBe(1);
    expect((await db.query(DEMO_FILE_KEYS_SQL)).rows).toEqual([{ storage_key: "products/demo/test.zip" }]);
  });

  it("finds no conflicts when only test accounts used demo products", async () => {
    expect((await db.query(CONFLICT_SQL)).rows).toHaveLength(0);
  });

  it("removes exactly the demo/test data and keeps the real customer, order, access and product", async () => {
    const realOrders = await one<{ n: number }>("select count(*)::int n from public.orders where customer_email = 'real.customer@gmail.com'");
    await db.exec(`begin; ${APPLY_SQL} commit;`);
    const after = await one<Record<string, number>>(REPORT_SQL);
    expect(after).toMatchObject({ demo_products: 0, demo_reviews: 0, demo_files: 0, test_orders: 0, test_accounts: 0, test_coupons: 0, real_products_kept: 1, real_orders_kept: 1, real_accounts_kept: 1 });
    expect((await one<{ n: number }>("select count(*)::int n from public.orders where customer_email = 'real.customer@gmail.com'")).n).toBe(realOrders.n);
    expect((await one<{ n: number }>("select count(*)::int n from public.entitlements where user_id = $1 and product_id = $2 and status = 'active'", [real, realProduct])).n).toBe(1);
    expect((await one<{ n: number }>("select count(*)::int n from public.profiles where email ilike '%@sourcehub.test'")).n).toBe(0);
    // Categories, plans, pages and settings are real site content: kept.
    for (const t of ["categories", "membership_plans", "pages", "site_settings"]) {
      expect((await one<{ n: number }>(`select count(*)::int n from public.${t}`)).n, t).toBeGreaterThan(0);
    }
  });

  it("aborts when a real customer has access to a demo product", async () => {
    const db2 = await createTestDb();
    const demo = (await db2.query<{ id: string }>("select id from public.products where is_demo limit 1")).rows[0].id;
    const buyer = await createUser(db2, "buyer@gmail.com");
    await db2.query("insert into public.entitlements (user_id, product_id, source) values ($1, $2, 'admin_grant')", [buyer, demo]);
    const conflicts = (await db2.query<{ kind: string; email: string }>(CONFLICT_SQL)).rows;
    expect(conflicts).toEqual([expect.objectContaining({ kind: "entitlement", email: "buyer@gmail.com" })]);
  });
});
