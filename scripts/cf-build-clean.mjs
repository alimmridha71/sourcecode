// Builds the Cloudflare Worker WITHOUT baking .env files into it.
//
// Why: @opennextjs/cloudflare copies every value from .env / .env.local into the bundle
// (.open-next/cloudflare/next-env.mjs). That put the service-role key, CRON_SECRET,
// FILE_URL_SECRET and test passwords into the production Worker code, and would make a
// staging build silently use production settings.
//
// This script (used by every Cloudflare build: cf:build, deploy, preview, staging, CI):
//   1. reads ONLY the NEXT_PUBLIC_* values for the chosen environment
//      (--env staging → .env.staging, --env production → .env.local, or --from <file>;
//       with no file, e.g. in CI, from the process environment),
//   2. moves every .env* file (except .env.example) aside while building,
//   3. builds with those public values as process env (Next.js inlines them at build time),
//   4. always restores the files,
//   5. fails if the bundle contains any non-NEXT_PUBLIC_ variable, and
//   6. fails if any known secret value appears anywhere in .open-next (scripts/scan-secrets.mjs).
// Server secrets must be Worker secrets: `wrangler secret put … [--env staging]`.
//
// Usage: node scripts/cf-build-clean.mjs --env staging|production [--from <env file>] [--allow-missing-public]
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const envName = opt("--env");
if (!["staging", "production"].includes(envName)) {
  console.error("usage: node scripts/cf-build-clean.mjs --env staging|production [--from <env file>] [--allow-missing-public]");
  process.exit(2);
}
// --from: read NEXT_PUBLIC_* from another file (e.g. .env.production.pending for the emergency release).
const source = opt("--from") ?? (envName === "staging" ? ".env.staging" : ".env.local");
const fromFile = existsSync(source);
const publicVars = {};
if (fromFile) {
  for (const line of readFileSync(source, "utf8").split(/\r?\n/)) {
    const m = /^\s*(NEXT_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) publicVars[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} else if (opt("--from")) {
  console.error(`${source} not found`);
  process.exit(2);
} else {
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith("NEXT_PUBLIC_") && v) publicVars[k] = v;
}
for (const required of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_APP_URL"]) {
  if (publicVars[required]) continue;
  if (argv.includes("--allow-missing-public")) {
    console.warn(`warning: ${required} not set (build check only — do not deploy this bundle)`);
  } else {
    console.error(`${required} missing (${fromFile ? source : "process environment"})`);
    process.exit(2);
  }
}
console.log(`Building ${envName} with public values from ${fromFile ? source : "the process environment"}: ${Object.keys(publicVars).join(", ")}`);

// Same drive as the project (rename cannot cross drives on Windows); git-ignored.
const hidden = mkdtempSync(".tmp-env-hold-");
const moved = readdirSync(".").filter((f) => f.startsWith(".env") && f !== ".env.example");
for (const f of moved) renameSync(f, join(hidden, f));
console.log(`.env files held in ${hidden} during the build (moved back automatically; if the build is killed, move them back by hand).`);

let status = 1;
try {
  // Drop any NEXT_PUBLIC_/secret values inherited from the shell, then add the chosen public ones.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(NEXT_PUBLIC_|SUPABASE_|R2_|RESEND_|SSLCOMMERZ_|BKASH_|NAGAD_|STRIPE_|CRON_|FILE_URL_|ANTHROPIC_|E2E_)/.test(k)),
  );
  Object.assign(env, publicVars, { NODE_ENV: "production" });
  const args =
    process.platform === "win32"
      ? ["--require", "./scripts/windows-symlink-shim.cjs", "node_modules/@opennextjs/cloudflare/dist/cli/index.js", "build"]
      : ["node_modules/@opennextjs/cloudflare/dist/cli/index.js", "build"];
  status = spawnSync(process.execPath, args, { stdio: "inherit", env }).status ?? 1;
} finally {
  for (const f of moved) renameSync(join(hidden, f), f);
  rmdirSync(hidden);
}
if (status !== 0) process.exit(status);

const bundled = readFileSync(".open-next/cloudflare/next-env.mjs", "utf8");
const names = [...bundled.matchAll(/"([A-Z][A-Z0-9_]+)":/g)].map((m) => m[1]);
const leaked = names.filter((n) => !n.startsWith("NEXT_PUBLIC_") && n !== "NODE_ENV");
if (leaked.length) {
  console.error(`Refusing: the bundle contains non-public variables: ${leaked.join(", ")}`);
  process.exit(1);
}
// Final safety net: scan the whole Worker output for every known secret value.
const scan = spawnSync(process.execPath, ["scripts/scan-secrets.mjs", ".open-next"], { stdio: "inherit" });
if (scan.status !== 0) {
  console.error("Refusing: a known secret value was found in .open-next (see above). Do not deploy this build.");
  process.exit(1);
}
console.log(`Clean ${envName} build OK. Bundled variables: ${[...new Set(names)].join(", ") || "(none)"}; secret scan: clean.`);
