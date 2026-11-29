// Applies supabase/migrations/*.sql (in order) and optionally supabase/seed.sql.
// Tracks applied files in public._sourcehub_migrations, so re-running is safe.
//
// Two connection modes (secrets are read from env / .env.local and never printed):
//   1. SUPABASE_DB_URL                                   -> direct Postgres connection
//   2. SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF      -> Supabase Management API
//
// Usage:  node scripts/db-apply.mjs            (migrations only)
//         node scripts/db-apply.mjs --seed     (migrations + seed, seed runs once)
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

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

const db = await connect();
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
