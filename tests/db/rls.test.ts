import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, createUser } from "./pglite";

/**
 * Runs the real migrations + seed in PGlite (Postgres compiled to WASM) and
 * exercises RLS policies, privilege boundaries and the transactional business
 * functions exactly as Supabase would execute them.
 */
let db: PGlite;
let alice: string;
let bob: string;
let admin: string;
let superAdmin: string;
let productId: string;
let draftId: string;

async function one<T>(sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows[0];
}

async function createPaidableOrder(userId: string | null, email: string, total = 4500, currency = "BDT", pid = productId) {
  const o = await one<{ id: string }>(
    `insert into public.orders (user_id, customer_name, customer_email, currency, subtotal, total, payment_method, idempotency_key)
     values ($1, 'Test', $2, $3, $4, $4, 'sslcommerz', gen_random_uuid()::text) returning id`,
    [userId, email, currency, total],
  );
  await db.query(`insert into public.order_items (order_id, product_id, title, unit_price, line_total) values ($1, $2, 'Item', $3, $3)`, [o.id, pid, total]);
  const p = await one<{ id: string }>(`insert into public.payments (order_id, provider, amount, currency, status) values ($1, 'sslcommerz', $2, $3, 'pending') returning id`, [o.id, total, currency]);
  return { orderId: o.id, paymentId: p.id };
}

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  admin = await createUser(db, "admin@example.com", { role: "admin" });
  superAdmin = await createUser(db, "root@example.com", { role: "super_admin" });
  productId = (await one<{ id: string }>("select id from public.products where slug = 'demo-shopnest-ecommerce'")).id;
  draftId = (await one<{ id: string }>("insert into public.products (slug, title, regular_price, status) values ('secret-draft', 'Draft', 10, 'draft') returning id")).id;
  await db.query("insert into public.product_files (product_id, storage_key, file_name, file_ext, file_size) values ($1, 'products/x/secret.zip', 'secret.zip', 'zip', 100)", [productId]);
});

describe("signup & roles", () => {
  it("new users get a profile and the customer role, ignoring role metadata", async () => {
    const r = await one<{ role: string }>("select role from public.user_roles where user_id = $1", [alice]);
    expect(r.role).toBe("customer"); // createUser passes role: super_admin in metadata — it must be ignored
    const p = await one<{ email: string }>("select email from public.profiles where id = $1", [alice]);
    expect(p.email).toBe("alice@example.com");
  });

  it("a customer cannot change their own role", async () => {
    await asUser(db, alice, async () => {
      const r = await db.query("update public.user_roles set role = 'super_admin' where user_id = $1 returning id", [alice]);
      expect(r.rows).toHaveLength(0);
      await expect(db.query("insert into public.user_roles (user_id, role) values ($1, 'admin')", [alice])).rejects.toThrow();
    });
    expect((await one<{ role: string }>("select role from public.user_roles where user_id = $1", [alice])).role).toBe("customer");
  });

  it("a plain admin cannot change roles; a super admin can (but not their own)", async () => {
    await asUser(db, admin, async () => {
      const r = await db.query("update public.user_roles set role = 'admin' where user_id = $1 returning id", [bob]);
      expect(r.rows).toHaveLength(0);
    });
    await asUser(db, superAdmin, async () => {
      const r = await db.query("update public.user_roles set role = 'admin' where user_id = $1 returning id", [bob]);
      expect(r.rows).toHaveLength(1);
      await expect(db.query("update public.user_roles set role = 'customer' where user_id = $1", [superAdmin])).rejects.toThrow();
    });
    await db.query("update public.user_roles set role = 'customer' where user_id = $1", [bob]);
  });

  it("customers can edit their name but not status/email (column grants)", async () => {
    await asUser(db, alice, async () => {
      const ok = await db.query("update public.profiles set full_name = 'Alice A' where id = $1 returning id", [alice]);
      expect(ok.rows).toHaveLength(1);
      await expect(db.query("update public.profiles set status = 'active', email = 'x@y.z' where id = $1", [alice])).rejects.toThrow(/permission denied/);
      const other = await db.query("update public.profiles set full_name = 'hacked' where id = $1 returning id", [bob]);
      expect(other.rows).toHaveLength(0);
    });
  });

  it("suspended admins lose admin powers", async () => {
    await db.query("update public.profiles set status = 'suspended' where id = $1", [admin]);
    await asUser(db, admin, async () => {
      expect((await one<{ a: boolean }>("select public.is_admin() as a")).a).toBe(false);
    });
    await db.query("update public.profiles set status = 'active' where id = $1", [admin]);
    await asUser(db, admin, async () => {
      expect((await one<{ a: boolean }>("select public.is_admin() as a")).a).toBe(true);
    });
  });
});

describe("catalogue visibility", () => {
  it("anon sees published products but not drafts", async () => {
    await asUser(db, null, async () => {
      expect((await db.query("select id from public.products where id = $1", [productId])).rows).toHaveLength(1);
      expect((await db.query("select id from public.products where id = $1", [draftId])).rows).toHaveLength(0);
    });
  });
  it("private file records and coupons are hidden from anon and customers", async () => {
    await asUser(db, null, async () => {
      await expect(db.query("select * from public.product_files")).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from public.coupons")).rejects.toThrow(/permission denied/);
    });
    await asUser(db, alice, async () => {
      expect((await db.query("select storage_key from public.product_files")).rows).toHaveLength(0);
      expect((await db.query("select * from public.coupons")).rows).toHaveLength(0);
    });
    await asUser(db, admin, async () => {
      expect((await db.query("select storage_key from public.product_files")).rows.length).toBeGreaterThan(0);
      expect((await db.query("select id from public.products where id = $1", [draftId])).rows).toHaveLength(1);
    });
  });
  it("customers cannot write to the catalogue", async () => {
    await asUser(db, alice, async () => {
      const r = await db.query("update public.products set regular_price = 1 where id = $1 returning id", [productId]);
      expect(r.rows).toHaveLength(0);
      await expect(db.query("insert into public.categories (name, slug) values ('x', 'x')")).rejects.toThrow();
    });
  });
});

describe("orders & payments", () => {
  it("customers cannot create or modify orders/payments/entitlements directly", async () => {
    await asUser(db, alice, async () => {
      await expect(
        db.query("insert into public.orders (user_id, customer_name, customer_email, currency, subtotal, total, payment_method, idempotency_key) values ($1,'a','a@a.a','BDT',0,0,'x','k1')", [alice]),
      ).rejects.toThrow(/permission denied/);
      await expect(db.query("insert into public.entitlements (user_id, product_id, source) values ($1, $2, 'purchase')", [alice, productId])).rejects.toThrow(/permission denied/);
    });
  });

  it("payment functions are not callable by browser roles", async () => {
    const { orderId, paymentId } = await createPaidableOrder(alice, "alice@example.com");
    await asUser(db, alice, async () => {
      await expect(db.query("select public.mark_order_paid($1, $2, 'T', 4500, 'BDT')", [orderId, paymentId])).rejects.toThrow(/permission denied/);
      await expect(db.query("select public.consume_download($1, $2, null, null, null, 'admin')", [alice, productId])).rejects.toThrow(/permission denied/);
    });
  });

  it("amount and currency mismatches go to the admin review queue and grant nothing", async () => {
    const { orderId, paymentId } = await createPaidableOrder(alice, "alice@example.com");
    const under = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'T', 100, 'BDT') as r", [orderId, paymentId]);
    expect(under.r).toMatchObject({ status: "needs_review", reason: "amount_mismatch" });
    const over = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'T', 9000, 'BDT') as r", [orderId, paymentId]);
    expect(over.r).toMatchObject({ status: "needs_review", reason: "amount_mismatch" });
    const cur = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'T', 4500, 'USD') as r", [orderId, paymentId]);
    expect(cur.r).toMatchObject({ status: "needs_review", reason: "currency_mismatch" });
    expect((await one<{ status: string }>("select status from public.orders where id = $1", [orderId])).status).toBe("pending");
    expect((await db.query("select id from public.entitlements where order_id = $1", [orderId])).rows).toHaveLength(0);
    const q = await db.query<{ reason: string; seen_count: number }>("select reason, seen_count from public.payment_reviews where order_id = $1 order by reason", [orderId]);
    expect(q.rows).toEqual([{ reason: "amount_mismatch", seen_count: 2 }, { reason: "currency_mismatch", seen_count: 1 }]);
  });

  it("a late payment for a cancelled order grants no access and is queued once, even if the callback repeats", async () => {
    const p = (await one<{ id: string }>("select id from public.products where slug = 'demo-agency-html-template'")).id;
    const late = await createUser(db, "late@example.com");
    const { orderId, paymentId } = await createPaidableOrder(late, "late@example.com", 1200, "BDT", p);
    await db.query("update public.orders set status = 'cancelled', cancelled_at = now() where id = $1", [orderId]);
    for (let i = 0; i < 3; i++) {
      const r = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'LATE1', 1200, 'BDT') as r", [orderId, paymentId]);
      expect(r.r).toMatchObject({ status: "needs_review", reason: "late_payment_cancelled_order" });
    }
    expect((await one<{ status: string }>("select status from public.orders where id = $1", [orderId])).status).toBe("cancelled");
    expect((await db.query("select id from public.entitlements where order_id = $1", [orderId])).rows).toHaveLength(0);
    const q = await one<{ n: number; seen: number }>("select count(*)::int n, max(seen_count) seen from public.payment_reviews where payment_id = $1", [paymentId]);
    expect(q).toEqual({ n: 1, seen: 3 });
    expect((await one<{ failure_reason: string }>("select failure_reason from public.payments where id = $1", [paymentId])).failure_reason).toContain("late_payment_cancelled_order");
  });

  it("a second, different payment for an already paid order is queued as a duplicate payment", async () => {
    const p = (await one<{ id: string }>("select id from public.products where slug = 'demo-agency-html-template'")).id;
    const dupUser = await createUser(db, "dup@example.com");
    const { orderId, paymentId } = await createPaidableOrder(dupUser, "dup@example.com", 1300, "BDT", p);
    await db.query("select public.mark_order_paid($1, $2, 'D1', 1300, 'BDT')", [orderId, paymentId]);
    const again = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'D1', 1300, 'BDT') as r", [orderId, paymentId]);
    expect(again.r.status).toBe("already_paid");
    const second = await one<{ id: string }>("insert into public.payments (order_id, provider, amount, currency, status) values ($1, 'bkash', 1300, 'BDT', 'pending') returning id", [orderId]);
    const dup = await one<{ r: { status: string; reason: string } }>("select public.mark_order_paid($1, $2, 'D2', 1300, 'BDT') as r", [orderId, second.id]);
    expect(dup.r).toMatchObject({ status: "needs_review", reason: "duplicate_payment" });
    expect((await db.query("select id from public.invoices where order_id = $1", [orderId])).rows).toHaveLength(1);
  });

  it("the review queue is admin-only and the unchecked inner function is not callable directly", async () => {
    await asUser(db, alice, async () => {
      expect((await db.query("select id from public.payment_reviews")).rows).toHaveLength(0);
      await expect(db.query("insert into public.payment_reviews (reason) values ('x_y')")).rejects.toThrow(/permission denied/);
    });
    const priv = await one<{ ok: boolean }>("select has_function_privilege('service_role', 'public.mark_order_paid_unchecked(uuid, uuid, text, numeric, text, jsonb, uuid)', 'execute') as ok");
    expect(priv.ok).toBe(false);
    await asUser(db, admin, async () => {
      expect((await db.query("select id from public.payment_reviews")).rows.length).toBeGreaterThan(0);
    });
  });

  it("marks paid, grants entitlement + license + invoice, and is idempotent", async () => {
    const { orderId, paymentId } = await createPaidableOrder(alice, "alice@example.com");
    const first = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'TXN1', 4500, 'BDT') as r", [orderId, paymentId]);
    expect(first.r.status).toBe("paid");
    const second = await one<{ r: { status: string } }>("select public.mark_order_paid($1, $2, 'TXN1', 4500, 'BDT') as r", [orderId, paymentId]);
    expect(second.r.status).toBe("already_paid");
    const ents = await db.query("select id from public.entitlements where user_id = $1 and product_id = $2", [alice, productId]);
    expect(ents.rows).toHaveLength(1);
    expect((await db.query("select id from public.licenses where user_id = $1", [alice])).rows).toHaveLength(1);
    expect((await db.query("select id from public.invoices where order_id = $1", [orderId])).rows).toHaveLength(1);
    expect((await one<{ sales_count: number }>("select sales_count from public.products where id = $1", [productId])).sales_count).toBe(1);
  });

  it("a duplicate purchase never creates a duplicate entitlement", async () => {
    const { orderId, paymentId } = await createPaidableOrder(alice, "alice@example.com");
    await db.query("select public.mark_order_paid($1, $2, 'TXN2', 4500, 'BDT')", [orderId, paymentId]);
    expect((await db.query("select id from public.entitlements where user_id = $1 and product_id = $2", [alice, productId])).rows).toHaveLength(1);
  });

  it("customers only see their own orders and entitlements; admins see all", async () => {
    await asUser(db, bob, async () => {
      expect((await db.query("select id from public.orders")).rows).toHaveLength(0);
      expect((await db.query("select id from public.entitlements")).rows).toHaveLength(0);
      expect((await db.query("select id from public.licenses")).rows).toHaveLength(0);
    });
    await asUser(db, alice, async () => {
      expect((await db.query("select id from public.orders")).rows.length).toBeGreaterThan(0);
    });
    await asUser(db, admin, async () => {
      expect((await db.query("select id from public.orders where user_id = $1", [alice])).rows.length).toBeGreaterThan(0);
    });
  });

  it("guest orders are claimed only by a confirmed account with the same email", async () => {
    const otherProduct = (await one<{ id: string }>("select id from public.products where slug = 'demo-nova-ui-kit'")).id;
    const { orderId, paymentId } = await createPaidableOrder(null, "carol@example.com", 1900, "BDT", otherProduct);
    await db.query("select public.mark_order_paid($1, $2, 'G1', 1900, 'BDT')", [orderId, paymentId]);
    const unconfirmed = await createUser(db, "carol@example.com", { confirmed: false });
    expect((await one<{ n: number }>("select public.claim_guest_orders($1) as n", [unconfirmed])).n).toBe(0);
    await db.query("update auth.users set email_confirmed_at = now() where id = $1", [unconfirmed]);
    expect((await one<{ n: number }>("select public.claim_guest_orders($1) as n", [unconfirmed])).n).toBe(1);
    expect((await db.query("select id from public.entitlements where user_id = $1 and product_id = $2", [unconfirmed, otherProduct])).rows).toHaveLength(1);
  });

  it("full refunds revoke entitlements and licenses", async () => {
    const p = (await one<{ id: string }>("select id from public.products where slug = 'demo-restro-pos'")).id;
    const { orderId, paymentId } = await createPaidableOrder(bob, "bob@example.com", 2800, "BDT", p);
    await db.query("select public.mark_order_paid($1, $2, 'R1', 2800, 'BDT')", [orderId, paymentId]);
    await expect(db.query("select public.mark_order_refunded($1, 5000, $2)", [orderId, admin])).rejects.toThrow(/refund_exceeds_remaining/);
    const r = await one<{ r: { status: string } }>("select public.mark_order_refunded($1, 2800, $2, 'test') as r", [orderId, admin]);
    expect(r.r.status).toBe("refunded");
    expect((await one<{ status: string }>("select status from public.entitlements where order_id = $1", [orderId])).status).toBe("revoked");
  });

  it("partial refunds add up and can never exceed the order total", async () => {
    const p = (await one<{ id: string }>("select id from public.products where slug = 'demo-agency-html-template'")).id;
    const { orderId, paymentId } = await createPaidableOrder(bob, "bob@example.com", 1000, "BDT", p);
    await db.query("select public.mark_order_paid($1, $2, 'P1', 1000, 'BDT')", [orderId, paymentId]);
    const a = await one<{ r: { status: string; remaining: number } }>("select public.mark_order_refunded($1, 400, $2, 'partial') as r", [orderId, admin]);
    expect(a.r.status).toBe("partially_refunded");
    expect(Number(a.r.remaining)).toBe(600);
    expect((await one<{ status: string }>("select status from public.entitlements where order_id = $1", [orderId])).status).toBe("active");
    // A second refund request for more than what is left (e.g. two admins clicking at once) is rejected.
    await expect(db.query("select public.mark_order_refunded($1, 700, $2)", [orderId, admin])).rejects.toThrow(/refund_exceeds_remaining/);
    await expect(db.query("select public.mark_order_refunded($1, 0, $2)", [orderId, admin])).rejects.toThrow(/invalid_amount/);
    await expect(db.query("select public.mark_order_refunded($1, 0.001, $2)", [orderId, admin])).rejects.toThrow(/invalid_amount/);
    const b = await one<{ r: { status: string } }>("select public.mark_order_refunded($1, 600, $2, 'rest') as r", [orderId, admin]);
    expect(b.r.status).toBe("refunded");
    await expect(db.query("select public.mark_order_refunded($1, 1, $2)", [orderId, admin])).rejects.toThrow(/order_not_refundable/);
    expect(Number((await one<{ refunded_amount: string }>("select refunded_amount from public.payments where id = $1", [paymentId])).refunded_amount)).toBe(1000);
    // A payment arriving for a refunded order is queued, not re-granted.
    const late = await one<{ id: string }>("insert into public.payments (order_id, provider, amount, currency, status) values ($1, 'bkash', 1000, 'BDT', 'pending') returning id", [orderId]);
    const r = await one<{ r: { reason: string } }>("select public.mark_order_paid($1, $2, 'P2', 1000, 'BDT') as r", [orderId, late.id]);
    expect(r.r.reason).toBe("payment_on_refunded_order");
    expect((await one<{ status: string }>("select status from public.entitlements where order_id = $1", [orderId])).status).toBe("revoked");
  });

  it("coupon redemptions are counted once per order", async () => {
    const c = await one<{ id: string }>("insert into public.coupons (code, type, value) values ('ONCE10', 'percentage', 10) returning id");
    const p = (await one<{ id: string }>("select id from public.products where slug = 'demo-agency-html-template'")).id;
    const { orderId, paymentId } = await createPaidableOrder(bob, "bob@example.com", 540, "BDT", p);
    await db.query("update public.orders set coupon_id = $1, discount_total = 60 where id = $2", [c.id, orderId]);
    await db.query("select public.mark_order_paid($1, $2, 'C1', 540, 'BDT')", [orderId, paymentId]);
    await db.query("select public.mark_order_paid($1, $2, 'C1', 540, 'BDT')", [orderId, paymentId]);
    expect((await one<{ used_count: number }>("select used_count from public.coupons where id = $1", [c.id])).used_count).toBe(1);
  });
});

describe("downloads", () => {
  it("consume_download enforces purchase limits atomically", async () => {
    const ent = await one<{ id: string }>("select id from public.entitlements where user_id = $1 and product_id = $2", [alice, productId]);
    await db.query("update public.entitlements set download_limit = 2, downloads_used = 0 where id = $1", [ent.id]);
    await db.query("select public.consume_download($1, $2, null, $3, null, 'purchase')", [alice, productId, ent.id]);
    await db.query("select public.consume_download($1, $2, null, $3, null, 'purchase')", [alice, productId, ent.id]);
    await expect(db.query("select public.consume_download($1, $2, null, $3, null, 'purchase')", [alice, productId, ent.id])).rejects.toThrow(/download_not_allowed/);
    expect((await db.query("select id from public.download_logs where user_id = $1", [alice])).rows).toHaveLength(2);
  });

  it("cannot consume another user's entitlement", async () => {
    const ent = await one<{ id: string }>("select id from public.entitlements where user_id = $1 and product_id = $2", [alice, productId]);
    await db.query("update public.entitlements set download_limit = null where id = $1", [ent.id]);
    await expect(db.query("select public.consume_download($1, $2, null, $3, null, 'purchase')", [bob, productId, ent.id])).rejects.toThrow(/download_not_allowed/);
  });

  it("membership downloads respect daily limits and expiry", async () => {
    const plan = await one<{ id: string }>("insert into public.membership_plans (name, slug, interval, duration_days, price, daily_download_limit, all_eligible_products) values ('T', 'test-plan', 'monthly', 30, 1, 1, true) returning id");
    const memId = (await one<{ id: string }>("select public.activate_membership($1, $2, null) as id", [bob, plan.id])).id;
    await db.query("select public.consume_download($1, $2, null, null, $3, 'membership')", [bob, productId, memId]);
    await expect(db.query("select public.consume_download($1, $2, null, null, $3, 'membership')", [bob, productId, memId])).rejects.toThrow(/daily_limit_reached/);
    await db.query("update public.memberships set expires_at = now() - interval '1 day' where id = $1", [memId]);
    await expect(db.query("select public.consume_download($1, $2, null, null, $3, 'membership')", [bob, productId, memId])).rejects.toThrow(/membership_inactive/);
  });

  it("renewing the same plan extends; lifetime never expires", async () => {
    const lifetime = (await one<{ id: string }>("select id from public.membership_plans where slug = 'lifetime'")).id;
    const id = (await one<{ id: string }>("select public.activate_membership($1, $2, null) as id", [alice, lifetime])).id;
    expect((await one<{ expires_at: string | null }>("select expires_at from public.memberships where id = $1", [id])).expires_at).toBeNull();
    const monthly = (await one<{ id: string }>("select id from public.membership_plans where slug = 'monthly'")).id;
    const m1 = (await one<{ id: string }>("select public.activate_membership($1, $2, null) as id", [admin, monthly])).id;
    const m2 = (await one<{ id: string }>("select public.activate_membership($1, $2, null) as id", [admin, monthly])).id;
    expect(m2).toBe(m1);
    const days = await one<{ d: number }>("select extract(day from expires_at - now())::int as d from public.memberships where id = $1", [m1]);
    expect(days.d).toBeGreaterThanOrEqual(59);
  });
});

describe("reviews & support", () => {
  it("only verified purchasers can review, and reviews are forced to pending", async () => {
    await asUser(db, bob, async () => {
      await expect(db.query("insert into public.reviews (product_id, user_id, reviewer_name, rating, body) values ($1, $2, 'Bob', 5, 'great stuff')", [productId, bob])).rejects.toThrow();
    });
    await asUser(db, alice, async () => {
      // Moderation and demo columns cannot even be written by customers.
      await expect(
        db.query("insert into public.reviews (product_id, user_id, reviewer_name, rating, body, status, is_demo) values ($1, $2, 'Alice', 5, 'great stuff', 'approved', true)", [productId, alice]),
      ).rejects.toThrow(/permission denied/);
      const r = await db.query<{ status: string; reviewer_name: string }>(
        "insert into public.reviews (product_id, user_id, reviewer_name, rating, body) values ($1, $2, 'SourceHub Official', 5, 'great stuff') returning status, reviewer_name",
        [productId, alice],
      );
      expect(r.rows[0].status).toBe("pending");
      // The public name always comes from the customer's own profile.
      expect(r.rows[0].reviewer_name).not.toBe("SourceHub Official");
      // No reviews in somebody else's name.
      await expect(db.query("insert into public.reviews (product_id, user_id, reviewer_name, rating, body) values ($1, $2, 'Bob', 1, 'bad bad')", [productId, bob])).rejects.toThrow();
    });
  });

  it("a verified customer can edit their review text, which goes back to moderation", async () => {
    await db.query("update public.reviews set status = 'approved' where product_id = $1 and user_id = $2", [productId, alice]);
    await asUser(db, alice, async () => {
      const r = await db.query<{ status: string; rating: number }>("update public.reviews set rating = 4, body = 'still great' where product_id = $1 and user_id = $2 returning status, rating", [productId, alice]);
      expect(r.rows[0]).toEqual({ status: "pending", rating: 4 });
    });
  });

  it("a verified customer cannot move their review to a product they never bought", async () => {
    const unpurchased = (await one<{ id: string }>("select id from public.products where slug = 'demo-restro-pos'")).id;
    expect((await db.query("select id from public.entitlements where user_id = $1 and product_id = $2 and status = 'active'", [alice, unpurchased])).rows).toHaveLength(0);
    await asUser(db, alice, async () => {
      await expect(db.query("update public.reviews set product_id = $1 where product_id = $2 and user_id = $3", [unpurchased, productId, alice])).rejects.toThrow(/permission denied/);
      await expect(db.query("update public.reviews set user_id = $1 where product_id = $2 and user_id = $3", [bob, productId, alice])).rejects.toThrow(/permission denied/);
      await expect(db.query("update public.reviews set status = 'approved' where product_id = $1 and user_id = $2", [productId, alice])).rejects.toThrow(/permission denied/);
      await expect(db.query("update public.reviews set is_demo = true, admin_response = 'fake' where product_id = $1 and user_id = $2", [productId, alice])).rejects.toThrow(/permission denied/);
    });
    expect((await one<{ product_id: string }>("select product_id from public.reviews where user_id = $1 and body = 'still great'", [alice])).product_id).toBe(productId);
  });

  it("the trigger still blocks locked fields if a future grant mistake allowed them", async () => {
    const unpurchased = (await one<{ id: string }>("select id from public.products where slug = 'demo-restro-pos'")).id;
    await db.query("grant update (product_id, status) on public.reviews to authenticated");
    try {
      await asUser(db, alice, async () => {
        await expect(db.query("update public.reviews set product_id = $1 where product_id = $2 and user_id = $3", [unpurchased, productId, alice])).rejects.toThrow(/review_field_locked|new row violates/);
        await expect(db.query("update public.reviews set status = 'approved' where product_id = $1 and user_id = $2", [productId, alice])).rejects.toThrow(/review_field_locked/);
      });
    } finally {
      await db.query("revoke update (product_id, status) on public.reviews from authenticated");
    }
  });

  it("review titles are length-limited", async () => {
    await asUser(db, alice, async () => {
      await expect(db.query("update public.reviews set title = repeat('x', 300) where product_id = $1 and user_id = $2", [productId, alice])).rejects.toThrow(/review_title_too_long/);
    });
  });

  it("purchase ownership is re-checked on every edit (a refunded customer cannot edit)", async () => {
    await db.query("update public.entitlements set status = 'revoked' where user_id = $1 and product_id = $2", [alice, productId]);
    try {
      await asUser(db, alice, async () => {
        const r = await db.query("update public.reviews set body = 'edited after refund' where product_id = $1 and user_id = $2 returning id", [productId, alice]);
        expect(r.rows).toHaveLength(0);
      });
    } finally {
      await db.query("update public.entitlements set status = 'active' where user_id = $1 and product_id = $2", [alice, productId]);
    }
  });

  it("customers cannot impersonate staff in support messages", async () => {
    const t = await asUser(db, alice, async () => one<{ id: string }>("insert into public.support_tickets (user_id, subject, description) values ($1, 'Help me', 'Something broke') returning id", [alice]));
    await asUser(db, alice, async () => {
      const m = await db.query<{ is_staff: boolean }>("insert into public.support_messages (ticket_id, body, is_staff) values ($1, 'hi', true) returning is_staff", [t.id]);
      expect(m.rows[0].is_staff).toBe(false);
    });
    await asUser(db, bob, async () => {
      await expect(db.query("insert into public.support_messages (ticket_id, body) values ($1, 'snoop')", [t.id])).rejects.toThrow();
      expect((await db.query("select id from public.support_tickets where id = $1", [t.id])).rows).toHaveLength(0);
    });
  });
});

describe("rate limiting", () => {
  it("allows up to the limit within the window", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push((await one<{ ok: boolean }>("select public.check_rate_limit('t:1', 3, 60) as ok")).ok);
    expect(results).toEqual([true, true, true, false]);
  });
});

describe("incomplete orders tracker (checkout_leads)", () => {
  it("only admins can read leads; browser roles cannot insert them", async () => {
    await db.query("insert into public.checkout_leads (session_key, name, phone, phone_key, email, total) values (gen_random_uuid()::text, 'Lead', '01711111111', public.phone_key('01711111111'), 'lead@example.com', 1800)");
    await asUser(db, alice, async () => {
      expect((await db.query("select id from public.checkout_leads")).rows).toHaveLength(0);
      await expect(db.query("insert into public.checkout_leads (session_key) values ('x')")).rejects.toThrow(/permission denied/);
    });
    await asUser(db, admin, async () => {
      expect((await db.query("select id from public.checkout_leads")).rows.length).toBeGreaterThan(0);
    });
  });

  it("phone_key matches local and international formats", async () => {
    const r = await one<{ a: string; b: string; c: string | null }>("select public.phone_key('+880 1712-345678') a, public.phone_key('01712345678') b, public.phone_key('123') c");
    expect(r.a).toBe("1712345678");
    expect(r.b).toBe(r.a);
    expect(r.c).toBeNull();
  });

  it("a paid order converts the matching open lead (by phone) and leaves others alone", async () => {
    const lead = await one<{ id: string }>(
      "insert into public.checkout_leads (session_key, name, phone, phone_key, total) values (gen_random_uuid()::text, 'Dave', '01799999999', public.phone_key('01799999999'), 1800) returning id",
    );
    const other = await one<{ id: string }>(
      "insert into public.checkout_leads (session_key, name, phone, phone_key, total) values (gen_random_uuid()::text, 'Eve', '01788888888', public.phone_key('01788888888'), 1800) returning id",
    );
    const lost = await one<{ id: string }>(
      "insert into public.checkout_leads (session_key, name, phone, phone_key, total, status) values (gen_random_uuid()::text, 'Dave old', '01799999999', public.phone_key('01799999999'), 1800, 'lost') returning id",
    );
    const { orderId, paymentId } = await createPaidableOrder(null, "dave@example.com", 4500);
    await db.query("update public.orders set customer_phone = '+8801799999999' where id = $1", [orderId]);
    await db.query("select public.mark_order_paid($1, $2, 'L1', 4500, 'BDT')", [orderId, paymentId]);
    const row = await one<{ status: string; order_id: string; converted_at: string | null }>("select status, order_id, converted_at from public.checkout_leads where id = $1", [lead.id]);
    expect(row.status).toBe("converted");
    expect(row.order_id).toBe(orderId);
    expect(row.converted_at).not.toBeNull();
    expect((await one<{ status: string }>("select status from public.checkout_leads where id = $1", [other.id])).status).toBe("incomplete");
    expect((await one<{ status: string }>("select status from public.checkout_leads where id = $1", [lost.id])).status).toBe("lost");
  });
});
