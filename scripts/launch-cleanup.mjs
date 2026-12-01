// Launch cleanup: removes DEMO catalogue data and TEST accounts/orders before going live.
//
// Removes ONLY rows that are explicitly test/demo data:
//   - products with is_demo = true (and, by cascade, their images, versions, file rows, tags, wishlist rows)
//   - reviews with is_demo = true
//   - orders whose customer email ends in @sourcehub.test (payments, items, invoices cascade)
//   - user accounts whose email ends in @sourcehub.test (profile, roles, entitlements cascade)
//   - the test coupon WELCOME10
//   - the R2 objects of the demo products' files (after the database commit)
// Never touches anything else. Aborts (and changes nothing) if a REAL customer has an order for, or access to,
// a demo product.
//
// Usage (SUPABASE_DB_URL in the shell only, never in a file):
//   node scripts/launch-cleanup.mjs                       # DRY RUN (default): read-only report
//   node scripts/launch-cleanup.mjs --apply --confirm-production=hummczdommcrusxbleog
//   (staging: --apply alone; R2 deletes use the staging bucket)
// Refuses to apply while no real (non-demo) product exists, so the store is never left empty by accident.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { ENVIRONMENTS } from "../config/environments.mjs";

export const TEST_EMAIL = "%@sourcehub.test";
export const TEST_COUPONS = ["WELCOME10"];

/** What would be removed (read-only). */
export const REPORT_SQL = `
select
  (select count(*) from public.products where is_demo)::int as demo_products,
  (select count(*) from public.reviews where is_demo)::int as demo_reviews,
  (select count(*) from public.product_files f join public.products p on p.id = f.product_id where p.is_demo)::int as demo_files,
  (select count(*) from public.orders where customer_email ilike '${TEST_EMAIL}')::int as test_orders,
  (select count(*) from auth.users where email ilike '${TEST_EMAIL}')::int as test_accounts,
  (select count(*) from public.coupons where code = any(array[${TEST_COUPONS.map((c) => `'${c}'`).join(",")}]))::int as test_coupons,
  (select count(*) from public.products where not is_demo)::int as real_products_kept,
  (select count(*) from public.orders where customer_email not ilike '${TEST_EMAIL}')::int as real_orders_kept,
  (select count(*) from auth.users where email not ilike '${TEST_EMAIL}')::int as real_accounts_kept`;

/** Real customers (not @sourcehub.test) who bought or were granted a demo product: cleanup must not proceed. */
export const CONFLICT_SQL = `
select 'entitlement' as kind, pr.email, p.slug
  from public.entitlements e join public.products p on p.id = e.product_id join public.profiles pr on pr.id = e.user_id
  where p.is_demo and pr.email not ilike '${TEST_EMAIL}'
union all
select 'order', o.customer_email, p.slug
  from public.order_items i join public.orders o on o.id = i.order_id join public.products p on p.id = i.product_id
  where p.is_demo and o.customer_email not ilike '${TEST_EMAIL}' and o.status = 'paid'`;

export const DEMO_FILE_KEYS_SQL = `select f.storage_key from public.product_files f join public.products p on p.id = f.product_id where p.is_demo order by 1`;

/** The deletions, in dependency order. Run inside ONE transaction. */
export const APPLY_SQL = `
delete from public.orders where customer_email ilike '${TEST_EMAIL}';
delete from public.reviews where is_demo;
delete from public.products where is_demo;
delete from public.coupons where code = any(array[${TEST_COUPONS.map((c) => `'${c}'`).join(",")}]);
delete from auth.users where email ilike '${TEST_EMAIL}';`;

function refOf(url) {
  const m = /postgres\.([a-z0-9]{20})[:@]/.exec(url ?? "") ?? /db\.([a-z0-9]{20})\.supabase\.co/.exec(url ?? "");
  return m ? m[1] : null;
}

async function main() {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    console.error("Set SUPABASE_DB_URL (session pooler connection string) in this shell.");
    process.exit(2);
  }
  const ref = refOf(url);
  const envName = Object.entries(ENVIRONMENTS).find(([, e]) => e.supabaseRef === ref)?.[0];
  if (!envName) {
    console.error("✗ not a known SourceHub database; nothing was changed.");
    process.exit(2);
  }
  const apply = process.argv.includes("--apply");
  if (apply && envName === "production" && process.argv.find((a) => a.startsWith("--confirm-production="))?.split("=")[1] !== ENVIRONMENTS.production.supabaseRef) {
    console.error("✗ refusing to change PRODUCTION without --confirm-production=<production ref>. Run without --apply first.");
    process.exit(2);
  }
  console.log(`target: ${envName} (${ref})${apply ? "" : " — DRY RUN, read-only"}`);

  const { default: pg } = await import("pg");
  const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await db.connect();
  try {
    await db.query(apply ? "begin" : "begin transaction read only");
    const report = (await db.query(REPORT_SQL)).rows[0];
    console.log("will remove / keep:", report);
    // Removing the demo catalogue before real products are added would leave an empty store.
    if (report.real_products_kept === 0 && !process.argv.includes("--allow-empty-catalogue")) {
      const msg = "no real (non-demo) products exist yet: cleanup would leave the store EMPTY. Add your real products first (or pass --allow-empty-catalogue).";
      if (apply) {
        await db.query("rollback");
        console.error(`✗ ${msg} Nothing was changed.`);
        process.exit(1);
      }
      console.warn(`⚠ ${msg}`);
    }
    const conflicts = (await db.query(CONFLICT_SQL)).rows;
    if (conflicts.length) {
      console.error(`✗ ${conflicts.length} real customer record(s) use demo products — cleanup aborted, nothing changed:`);
      for (const c of conflicts.slice(0, 20)) console.error(`  ${c.kind}: ${c.email} → ${c.slug}`);
      await db.query("rollback");
      process.exit(1);
    }
    const keys = (await db.query(DEMO_FILE_KEYS_SQL)).rows.map((r) => r.storage_key);
    if (!apply) {
      await db.query("rollback");
      console.log(`✓ dry run OK — ${keys.length} R2 object(s) would also be deleted. Nothing was changed.`);
      return;
    }
    await db.query(APPLY_SQL);
    await db.query("commit");
    await db.query("notify pgrst, 'reload schema'").catch(() => {});
    console.log("✓ database cleanup committed");

    const bucket = envName === "production" ? "sourcecode" : "sourcecode-staging";
    let failed = 0;
    for (const key of keys) {
      const r = spawnSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "r2", "object", "delete", `${bucket}/${key}`, "--remote"], { encoding: "utf8" });
      if (r.status !== 0) failed++;
    }
    console.log(`R2: ${keys.length - failed}/${keys.length} demo file object(s) deleted from ${bucket}${failed ? ` (${failed} failed — delete them in the dashboard)` : ""}`);
  } catch (e) {
    await db.query("rollback").catch(() => {});
    console.error(`✗ cleanup failed and was rolled back: ${e.message}`);
    process.exit(1);
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
