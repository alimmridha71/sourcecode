// Builds the Cloudflare Worker WITHOUT baking .env files into it, with environment guards.
//
// Why: @opennextjs/cloudflare copies every value from .env / .env.local into the bundle
// (.open-next/cloudflare/next-env.mjs). That once put the service-role key, CRON_SECRET,
// FILE_URL_SECRET and test passwords into the production Worker code.
//
// This script (used by every Cloudflare build: cf:build, deploy, preview, staging, CI):
//   1. reads ONLY allow-listed NEXT_PUBLIC_* values (config/environments.mjs) for the chosen environment
//      (--env staging → .env.staging, --env production → .env.local, or --from <file>;
//       with no file, e.g. in CI, from the process environment),
//   2. validates them: required names present; the Supabase project belongs to THIS environment;
//      the app URL is allowed for this environment; the public key is not a secret key,
//   3. moves every .env* file (except .env.example) aside while building and ALWAYS restores them
//      (also on Ctrl+C / kill / crash; a hold folder left by a hard kill is recovered on the next run),
//   4. builds with only those public values in the environment,
//   5. fails if the bundle contains any non-allow-listed variable,
//   6. fails if the output contains the OTHER environment's Supabase project or keys, a Supabase secret key,
//      or any known secret value (scripts/scan-secrets.mjs).
// Server secrets must be Worker secrets: `wrangler secret put … [--env staging]`.
//
// Usage: node scripts/cf-build-clean.mjs --env staging|production [--from <env file>] [--allow-missing-public]
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { ENVIRONMENTS, PUBLIC_ALLOWLIST, PUBLIC_REQUIRED, allowedAppUrls, supabaseKeyKind, supabaseRefOf } from "../config/environments.mjs";

const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const envName = opt("--env");
const allowMissing = argv.includes("--allow-missing-public");
if (!ENVIRONMENTS[envName]) {
  console.error(`usage: node scripts/cf-build-clean.mjs --env ${Object.keys(ENVIRONMENTS).join("|")} [--from <env file>] [--allow-missing-public]`);
  process.exit(2);
}
const target = ENVIRONMENTS[envName];
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(2);
};

// ---------------------------------------------------------------------------
// 0. Recover .env files left in a hold folder by a previous run that was killed hard.
// ---------------------------------------------------------------------------
for (const dir of readdirSync(".").filter((f) => f.startsWith(".tmp-env-hold-") && statSync(f).isDirectory())) {
  for (const f of readdirSync(dir)) {
    if (existsSync(f)) fail(`both ${f} and ${dir}/${f} exist — resolve by hand before building`);
    renameSync(join(dir, f), f);
    console.log(`recovered ${f} from an interrupted build (${dir})`);
  }
  rmdirSync(dir);
}

// ---------------------------------------------------------------------------
// 1–2. Read and validate the public values.
// ---------------------------------------------------------------------------
const source = opt("--from") ?? target.envFile;
const fromFile = existsSync(source);
const publicVars = {};
if (fromFile) {
  for (const line of readFileSync(source, "utf8").split(/\r?\n/)) {
    const m = /^\s*(NEXT_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) publicVars[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} else if (opt("--from")) {
  fail(`${source} not found`);
} else {
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith("NEXT_PUBLIC_") && v) publicVars[k] = v;
}
const origin = fromFile ? source : "the process environment";

const unknown = Object.keys(publicVars).filter((k) => !PUBLIC_ALLOWLIST.includes(k));
if (unknown.length) fail(`not on the public allowlist (config/environments.mjs): ${unknown.join(", ")} in ${origin}`);

const missing = PUBLIC_REQUIRED.filter((k) => !publicVars[k]);
if (missing.length) {
  if (!allowMissing) fail(`missing in ${origin}: ${missing.join(", ")}`);
  console.warn(`warning: ${missing.join(", ")} not set (build check only — do not deploy this bundle)`);
}
if (publicVars.NEXT_PUBLIC_SUPABASE_URL) {
  const ref = supabaseRefOf(publicVars.NEXT_PUBLIC_SUPABASE_URL);
  if (ref !== target.supabaseRef) {
    const owner = Object.entries(ENVIRONMENTS).find(([, e]) => e.supabaseRef === ref)?.[0];
    fail(`NEXT_PUBLIC_SUPABASE_URL is not the ${envName} Supabase project${owner ? ` (it belongs to ${owner})` : ""} — refusing to mix environments`);
  }
}
if (publicVars.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  const kind = supabaseKeyKind(publicVars.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (kind === "secret") fail("NEXT_PUBLIC_SUPABASE_ANON_KEY holds a SECRET/service-role key — it would be shipped to every browser. Use the publishable key.");
  if (kind === "unknown") fail("NEXT_PUBLIC_SUPABASE_ANON_KEY is not a recognised Supabase publishable/anon key");
}
if (publicVars.NEXT_PUBLIC_APP_URL && !allowedAppUrls(envName).includes(publicVars.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""))) {
  fail(`NEXT_PUBLIC_APP_URL is not an allowed ${envName} URL (config/environments.mjs or SOURCEHUB_EXTRA_APP_URLS)`);
}
console.log(`Building ${envName} with allow-listed public values from ${origin}: ${Object.keys(publicVars).join(", ") || "(none)"}`);

// ---------------------------------------------------------------------------
// 3–4. Hide .env files, build, ALWAYS restore.
// ---------------------------------------------------------------------------
const hidden = mkdtempSync(".tmp-env-hold-"); // same drive as the project (Windows can't rename across drives); git-ignored
const moved = readdirSync(".").filter((f) => f.startsWith(".env") && f !== ".env.example");
for (const f of moved) renameSync(f, join(hidden, f));
let restored = false;
function restore() {
  if (restored) return;
  restored = true;
  for (const f of moved) if (existsSync(join(hidden, f))) renameSync(join(hidden, f), f);
  try {
    rmdirSync(hidden);
  } catch {
    /* not empty only if something odd happened; the next run recovers it */
  }
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { restore(); process.exit(130); });
process.on("uncaughtException", (e) => { restore(); console.error(e); process.exit(1); });
process.on("exit", restore);
console.log(`.env files held in ${hidden} during the build (restored automatically, also on Ctrl+C or failure).`);

const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(NEXT_PUBLIC_|SUPABASE_|R2_|RESEND_|EMAIL_|ADMIN_|SSLCOMMERZ_|BKASH_|NAGAD_|STRIPE_|CRON_|FILE_URL_|ANTHROPIC_|E2E_|STAGING_|CLOUDFLARE_API)/.test(k)),
);
Object.assign(env, publicVars, { NODE_ENV: "production" });
// Data cached by an earlier build (Next fetch cache, OpenNext output) may come from the OTHER environment's
// database: a staging build must never ship production data (or the reverse). Always start from empty.
for (const dir of [".next", ".open-next"]) rmSync(dir, { recursive: true, force: true });
console.log("cleared .next and .open-next (no cached data from a previous build is reused)");

const args =
  process.platform === "win32"
    ? ["--require", "./scripts/windows-symlink-shim.cjs", "node_modules/@opennextjs/cloudflare/dist/cli/index.js", "build"]
    : ["node_modules/@opennextjs/cloudflare/dist/cli/index.js", "build"];
const status = await new Promise((resolve) => {
  const child = spawn(process.execPath, args, { stdio: "inherit", env });
  child.on("exit", (code) => resolve(code ?? 1));
  child.on("error", () => resolve(1));
});
restore();
if (status !== 0) process.exit(status);

// ---------------------------------------------------------------------------
// 5–6. Verify the output.
// ---------------------------------------------------------------------------
const bundled = readFileSync(".open-next/cloudflare/next-env.mjs", "utf8");
const names = [...new Set([...bundled.matchAll(/"([A-Z][A-Z0-9_]+)":/g)].map((m) => m[1]))];
const leaked = names.filter((n) => !PUBLIC_ALLOWLIST.includes(n) && n !== "NODE_ENV");
if (leaked.length) fail(`the bundle contains non-public variables: ${leaked.join(", ")}`);

const otherRefs = Object.entries(ENVIRONMENTS).filter(([n]) => n !== envName).map(([n, e]) => [n, e.supabaseRef]);
const scanDir = (dir, check) => {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir, { recursive: true })) {
    const p = join(dir, String(f));
    if (!statSync(p).isFile() || statSync(p).size > 60 * 1024 * 1024) continue;
    check(readFileSync(p).toString("latin1"), p);
  }
};
let crossProblems = 0;
scanDir(".open-next", (text, p) => {
  for (const [n, ref] of otherRefs) {
    if (text.includes(ref)) {
      crossProblems++;
      console.error(`✗ ${n} Supabase project referenced in the ${envName} build: ${p}`);
    }
  }
});
scanDir(".open-next/assets", (text, p) => {
  if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text) || /c2VydmljZV9yb2xl|InNlcnZpY2Vfcm9sZS/.test(text)) {
    crossProblems++;
    console.error(`✗ a Supabase SECRET key pattern is in a browser file: ${p}`);
  }
});
if (crossProblems) fail(`${crossProblems} environment-separation problem(s) — do not deploy this build`);

const scan = spawnSync(process.execPath, ["scripts/scan-secrets.mjs", ".open-next"], { stdio: "inherit" });
if (scan.status !== 0) fail("a known secret value was found in .open-next (see above). Do not deploy this build.");
console.log(`Clean ${envName} build OK. Bundled variables: ${names.join(", ") || "(none)"}; environment separation verified; secret scan: clean.`);
