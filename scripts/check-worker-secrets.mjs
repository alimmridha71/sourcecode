// Pre-deploy check: does the target Worker have every required secret? Prints NAMES only.
// Usage: node scripts/check-worker-secrets.mjs --env staging|production
import { spawnSync } from "node:child_process";
import { ENVIRONMENTS, OPTIONAL_WORKER_SECRETS, REQUIRED_WORKER_SECRETS } from "../config/environments.mjs";

const envName = process.argv[process.argv.indexOf("--env") + 1];
const target = ENVIRONMENTS[envName];
if (!target) {
  console.error(`usage: node scripts/check-worker-secrets.mjs --env ${Object.keys(ENVIRONMENTS).join("|")}`);
  process.exit(2);
}
const args = ["node_modules/wrangler/bin/wrangler.js", "secret", "list", "--format", "json", ...(target.wranglerEnv ? ["--env", target.wranglerEnv] : [])];
const r = spawnSync(process.execPath, args, { encoding: "utf8" });
const text = `${r.stdout ?? ""}`;
const start = text.indexOf("[");
let names = [];
try {
  names = JSON.parse(text.slice(start, text.lastIndexOf("]") + 1)).map((s) => s.name);
} catch {
  console.error(`✗ could not list secrets for ${target.worker} (are you logged in to wrangler / is CLOUDFLARE_API_TOKEN set?)`);
  process.exit(2);
}
const missing = REQUIRED_WORKER_SECRETS.filter((n) => !names.includes(n));
const optionalMissing = OPTIONAL_WORKER_SECRETS.filter((n) => !names.includes(n));
console.log(`${target.worker}: ${names.length} secrets set (${names.sort().join(", ")})`);
if (optionalMissing.length) console.log(`optional, not set: ${optionalMissing.join(", ")}`);
if (missing.length) {
  console.error(`✗ required secrets missing on ${target.worker}: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`✓ all required secrets present on ${target.worker}`);
