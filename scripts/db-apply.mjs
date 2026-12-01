// Applies supabase/migrations/*.sql (in order) and optionally supabase/seed.sql.
// Tracks applied files in public._sourcehub_migrations, so re-running is safe.
//
// Two connection modes (secrets are read from env / .env.local and never printed):
//   1. SUPABASE_DB_URL                                   -> direct Postgres connection
//   2. SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF      -> Supabase Management API
//
// Usage:  node scripts/db-apply.mjs --dry-run  (READ-ONLY preflight: target, applied, pending, conflicts; writes nothing)
//         node scripts/db-apply.mjs            (migrations only)
//         node scripts/db-apply.mjs --seed     (migrations + seed, seed runs once)
//
// PRODUCTION GUARD: writing to the production project needs --confirm-production=<production ref>.
// Without it the script stops before changing anything. (--dry-run never writes and needs no flag.)
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ENVIRONMENTS } from "../config/environments.mjs";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");

async function connect() {
  if (process.env.SUPABASE_DB_URL) {
    const { default: pg } = await import("pg");
    const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    return {
      query: async (sql, params = []) => (await client.query(sql, params)).rows,
      // Run a whole file atomically.
      script: async (sql) => {
        await client.query("begin");
        try {
          await client.query(sql);
          await client.query("commit");
        } catch (e) {
          await client.query("rollback");
          throw e;
        }
      },
      end: () => client.end(),
    };
  }
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const ref = process.env.SUPABASE_PROJECT_REF;
  if (!token || !ref) {
    console.error("Set SUPABASE_DB_URL, or SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF.");
    process.exit(1);
  }
  const run = async (sql) => {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 500)}`);
    return body ? JSON.parse(body) : [];
  };
  const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
  return {
    query: async (sql, params = []) => run(sql.replace(/\$(\d+)/g, (_, i) => lit(params[Number(i) - 1]))),
    // The query endpoint runs a multi-statement script in one implicit transaction.
    script: (sql) => run(`begin;\n${sql}\n;commit;`),
    end: async () => {},
  };
}

/** The Supabase project ref this run targets (refs are not secret), from the DB URL or SUPABASE_PROJECT_REF. */
export function targetRef(env = process.env) {
  const url = env.SUPABASE_DB_URL ?? "";
  const m = /postgres\.([a-z0-9]{20})[:@]/.exec(url) ?? /db\.([a-z0-9]{20})\.supabase\.co/.exec(url);
  return m ? m[1] : url ? null : env.SUPABASE_PROJECT_REF ?? null;
}
const DRY = process.argv.includes("--dry-run");
const ref = targetRef();
const envName = Object.entries(ENVIRONMENTS).find(([, e]) => e.supabaseRef === ref)?.[0] ?? "unknown";
console.log(`target: ${envName} (${ref ?? "unknown ref"})${DRY ? " — DRY RUN, read-only" : ""}`);
if (!DRY && envName === "production") {
  const confirm = process.argv.find((a) => a.startsWith("--confirm-production="))?.split("=")[1];
  if (confirm !== ENVIRONMENTS.production.supabaseRef) {
    console.error("✗ refusing to change PRODUCTION without --confirm-production=<production ref>. Run --dry-run first and follow docs/PRODUCTION_MIGRATION.md.");
    process.exit(2);
  }
}
if (!DRY && envName === "unknown") {
  console.error("✗ the target database is not a known SourceHub environment (config/environments.mjs); nothing was changed.");
  process.exit(2);
}

const db = await connect();
if (DRY) {
  try {
    await preflight(db);
  } finally {
    await db.end();
  }
  process.exit(0);
}
try {
  await db.query("create table if not exists public._sourcehub_migrations (name text primary key, applied_at timestamptz not null default now())");
  await db.query("alter table public._sourcehub_migrations enable row level security");
  const done = new Set((await db.query("select name from public._sourcehub_migrations")).map((r) => r.name));
  const dir = join("supabase", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) {
      console.log(`skip   ${file}`);
      continue;
    }
    try {
      await db.script(`${readFileSync(join(dir, file), "utf8")}\n;insert into public._sourcehub_migrations (name) values ('${file}');`);
    } catch (e) {
      throw new Error(`${file}: ${e.message}`);
    }
    console.log(`apply  ${file}`);
  }
  if (process.argv.includes("--seed")) {
    if (done.has("seed.sql")) console.log("skip   seed.sql (already seeded)");
    else {
      await db.script(`${readFileSync(join("supabase", "seed.sql"), "utf8")}\n;insert into public._sourcehub_migrations (name) values ('seed.sql');`);
      console.log("apply  seed.sql");
    }
  }
  // Make the Supabase REST API see new tables/columns/relationships right away.
  await db.query("notify pgrst, 'reload schema'");
  const rows = await db.query(
    "select (select count(*) from public.products)::int as products, (select count(*) from public.categories)::int as categories, (select count(*) from public.membership_plans)::int as plans",
  );
  console.log("database now has:", rows[0]);
} finally {
  await db.end();
}

/**
 * READ-ONLY preflight (--dry-run): only SELECTs; with a direct connection it runs inside a READ ONLY
 * transaction, so it cannot change anything even by mistake.
 */
async function preflight(db) {
  const ro = Boolean(process.env.SUPABASE_DB_URL);
  if (ro) await db.query("begin transaction read only");
  try {
    const tracked = (await db.query("select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = '_sourcehub_migrations'"))[0].n > 0;
    const done = new Set(tracked ? (await db.query("select name from public._sourcehub_migrations")).map((r) => r.name) : []);
    const files = readdirSync(join("supabase", "migrations")).filter((f) => f.endsWith(".sql")).sort();
    const pending = files.filter((f) => !done.has(f));
    console.log(`applied (${files.length - pending.length}/${files.length}): ${files.filter((f) => done.has(f)).map((f) => f.slice(0, 14)).join(", ") || "none"}`);
    console.log(`pending: ${pending.join(", ") || "none"}`);
    const unknown = [...done].filter((n) => n !== "seed.sql" && !files.includes(n));
    if (unknown.length) console.log(`⚠ applied but not in this repo: ${unknown.join(", ")}`);

    const problems = [];
    const tableExists = async (t) => (await db.query("select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = $1", [t]))[0].n > 0;
    // Objects a pending migration creates must not already exist untracked (that would mean a manual change).
    if (pending.some((f) => f.startsWith("20261130000008")) && (await tableExists("payment_reviews"))) problems.push("payment_reviews already exists although 0008 is not recorded");
    if (pending.some((f) => f.startsWith("20261201000009"))) {
      if (await tableExists("maintenance_runs")) problems.push("maintenance_runs already exists although 0009 is not recorded");
      const bad = await db.query("select status, count(*)::int n from public.email_logs where status not in ('queued','sent','failed','skipped','delivered','bounced','complained') group by status");
      if (bad.length) problems.push(`email_logs has statuses 0009's check would reject: ${JSON.stringify(bad)}`);
    }
    // Order matters: never apply a later migration while an earlier one is missing.
    const firstPending = files.indexOf(pending[0] ?? "");
    if (firstPending >= 0 && files.slice(firstPending).some((f) => done.has(f))) problems.push("a later migration is applied while an earlier one is pending (out of order)");

    const counts = (await db.query("select (select count(*) from public.orders)::int orders, (select count(*) from public.payments)::int payments, (select count(*) from public.entitlements)::int entitlements, (select count(*) from public.email_logs)::int email_logs, (select count(*) from public.products)::int products"))[0];
    console.log("row counts (record these before migrating):", counts);
    if (problems.length) {
      console.error(`✗ preflight found ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
      process.exitCode = 1;
    } else console.log("✓ preflight OK — nothing was changed");
  } finally {
    if (ro) await db.query("rollback");
  }
}
