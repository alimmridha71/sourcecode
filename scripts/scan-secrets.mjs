// Scans files / directories / stdin-like dumps for KNOWN secret values and common token patterns.
// Prints only the secret NAME, where it was found and how often — never the value.
//
// Usage:
//   node scripts/scan-secrets.mjs [--extra extra.json] <path>...
//     known values come from .env.local and .env.staging (non-public variables only),
//     plus an optional JSON file {"NAME": "value"} for credentials kept elsewhere.
// Exit code 1 if any known secret or high-confidence token pattern is found.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
let extraFile = null;
const targets = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--extra") extraFile = args[++i];
  else targets.push(args[i]);
}

/** Variables that are public by design (in the browser bundle) or not secret at all. */
const NOT_SECRET = /^(NEXT_PUBLIC_[A-Z0-9_]*|SSLCOMMERZ_SANDBOX|BKASH_SANDBOX|R2_BUCKET_NAME|R2_ENDPOINT|CLOUDFLARE_ACCOUNT_ID|SUPABASE_STAGING_PROJECT_REF|E2E_.*_EMAIL|STAGING_.*_EMAIL|STAGING_.*_ID|EMAIL_FROM|ADMIN_NOTIFICATION_EMAIL)$/; // sender/recipient addresses are public, not secrets

const known = new Map(); // name -> value
function loadEnv(file, prefix) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || !m[2] || NOT_SECRET.test(m[1])) continue;
    const v = m[2].replace(/^["']|["']$/g, "");
    if (v.length >= 8 && v !== "true" && v !== "false") known.set(`${prefix}${m[1]}`, v);
  }
}
loadEnv(".env.local", "");
loadEnv(".env.staging", "staging:");
loadEnv(".env.production.pending", "pending:");
if (extraFile && existsSync(extraFile)) {
  for (const [k, v] of Object.entries(JSON.parse(readFileSync(extraFile, "utf8")))) if (typeof v === "string" && v.length >= 8) known.set(k, v);
}

/** High-confidence patterns for credentials we might not know the value of. */
const PATTERNS = [
  ["github token", /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/g],
  ["supabase personal access token", /\bsbp_[a-f0-9]{30,}\b/g],
  ["supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{20,}\b/g],
  ["cloudflare api token", /\bcf(ut|at)_[A-Za-z0-9]{30,}\b/g],
  ["stripe live/test secret", /\b(sk|rk)_(live|test)_[A-Za-z0-9]{20,}\b/g],
  ["service_role JWT", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*?(c2VydmljZV9yb2xl|InNlcnZpY2Vfcm9sZS|ic2VydmljZV9yb2xlI)[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{20,}/g],
];

const SKIP_DIRS = new Set(["node_modules", ".git", "test-results", "playwright-report"]);
const findings = new Map(); // key -> count
function record(name, where, n) {
  const k = `${name}\t${where}`;
  findings.set(k, (findings.get(k) ?? 0) + n);
}
function count(hay, needle) {
  let n = 0;
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
}
function scanText(text, where) {
  for (const [name, value] of known) {
    const n = count(text, value);
    if (n) record(name, where, n);
  }
  for (const [name, re] of PATTERNS) {
    const m = text.match(re);
    if (m) {
      // Don't double-report a pattern hit that is already a known value.
      const unknown = m.filter((x) => ![...known.values()].includes(x));
      if (unknown.length) record(`pattern: ${name}`, where, unknown.length);
    }
  }
}
function walk(p) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const f of readdirSync(p)) if (!SKIP_DIRS.has(f)) walk(join(p, f));
  } else if (st.size < 60 * 1024 * 1024) {
    scanText(readFileSync(p).toString("latin1"), p);
  }
}
for (const t of targets) if (existsSync(t)) walk(t);

console.log(`known secret values loaded: ${known.size} (names: ${[...known.keys()].join(", ")})`);
if (!findings.size) {
  console.log("no secrets found");
  process.exit(0);
}
for (const [k, n] of findings) {
  const [name, where] = k.split("\t");
  console.log(`FOUND ${name} ×${n} in ${where}`);
}
process.exit(1);
