import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Boots an in-memory Postgres (PGlite) with a minimal stand-in for Supabase's
 * `auth` schema and roles, then applies the real migrations and seed.
 */
export const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
`;

/**
 * `before`: only apply migrations whose file name sorts before this one (to rebuild an
 * older production schema and test upgrading it).
 */
export async function createTestDb(opts: { before?: string } = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    if (opts.before && f >= opts.before) continue;
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(readFileSync(join(process.cwd(), "supabase", "seed.sql"), "utf8"));
  return db;
}

export async function applySqlFile(db: PGlite, ...path: string[]) {
  await db.exec(readFileSync(join(process.cwd(), ...path), "utf8"));
}

export async function createUser(db: PGlite, email: string, opts: { role?: "customer" | "admin" | "super_admin"; confirmed?: boolean } = {}) {
  const r = await db.query<{ id: string }>(
    "insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3) returning id",
    [email, opts.confirmed === false ? null : new Date().toISOString(), JSON.stringify({ full_name: email.split("@")[0], role: "super_admin" })],
  );
  const id = r.rows[0].id;
  if (opts.role && opts.role !== "customer") {
    await db.query("update public.user_roles set role = $1 where user_id = $2", [opts.role, id]);
  }
  return id;
}

/** Run a callback as a given role / user, then reset to the superuser. */
export async function asUser<T>(db: PGlite, userId: string | null, fn: () => Promise<T>, role = userId ? "authenticated" : "anon"): Promise<T> {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}
