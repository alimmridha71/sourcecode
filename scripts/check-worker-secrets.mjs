// Pre-deploy check: does the target Worker have every required secret? Prints NAMES only.
// Usage: node scripts/check-worker-secrets.mjs --env staging|production [--cron]
//   --cron: check the maintenance cron Worker (workers/cron/wrangler.jsonc) instead; it needs CRON_SECRET only.
import { spawnSync } from "node:child_process";
import { ENVIRONMENTS, OPTIONAL_WORKER_SECRETS, REQUIRED_WORKER_SECRETS } from "../config/environments.mjs";

const envName = process.argv[process.argv.indexOf("--env") + 1];
const target = ENVIRONMENTS[envName];
if (!target) {
  console.error(`usage: node scripts/check-worker-secrets.mjs --env ${Object.keys(ENVIRONMENTS).join("|")}`);
  process.exit(2);
}
const cron = process.argv.includes("--cron");
const workerName = cron ? target.cronWorker : target.worker;
const required = cron ? ["CRON_SECRET"] : REQUIRED_WORKER_SECRETS;
const optional = cron ? [] : OPTIONAL_WORKER_SECRETS;
const args = ["node_modules/wrangler/bin/wrangler.js", "secret", "list", "--format", "json", ...(cron ? ["-c", "workers/cron/wrangler.jsonc"] : []), ...(target.wranglerEnv ? ["--env", target.wranglerEnv] : [])];
const r = spawnSync(process.execPath, args, { encoding: "utf8" });
const text = `${r.stdout ?? ""}`;
const start = text.indexOf("[");
let names = [];
try {
  names = JSON.parse(text.slice(start, text.lastIndexOf("]") + 1)).map((s) => s.name);
} catch {
  console.error(`✗ could not list secrets for ${workerName} (are you logged in to wrangler / is CLOUDFLARE_API_TOKEN set?)`);
  process.exit(2);
}
const missing = required.filter((n) => !names.includes(n));
const optionalMissing = optional.filter((n) => !names.includes(n));
console.log(`${workerName}: ${names.length} secrets set (${names.sort().join(", ")})`);
if (optionalMissing.length) console.log(`optional, not set: ${optionalMissing.join(", ")}`);
if (missing.length) {
  console.error(`✗ required secrets missing on ${workerName}: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`✓ all required secrets present on ${workerName}`);
