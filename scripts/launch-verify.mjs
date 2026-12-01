// Post-deploy smoke + security check of a LIVE site. Read-only, needs no credentials.
// Usage: node scripts/launch-verify.mjs https://sourcehub.flixbangla.workers.dev [--expect-noindex]
// Exit code 0 only when every check passes. A Cloudflare error page (5xx) is reported as such.
const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https:\/\//.test(base)) {
  console.error("usage: node scripts/launch-verify.mjs https://<site> [--expect-noindex]");
  process.exit(2);
}
const expectNoindex = process.argv.includes("--expect-noindex"); // staging/previews
let failures = 0;
const check = (ok, label) => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
};
let platformRetries = 0;
/** GET/POST with up to 2 retries on Cloudflare/platform 5xx (e.g. Error 1102), counted and reported. */
async function get(p, init = {}) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(base + p, { redirect: "manual", ...init });
    if (r.status < 500 || attempt === 2) return r;
    platformRetries++;
    await new Promise((res) => setTimeout(res, 2500));
  }
}

// 1) Public pages answer
for (const p of ["/", "/products", "/categories", "/membership", "/reviews", "/login", "/register", "/cart", "/pages/refund-policy"]) {
  const r = await get(p);
  check(r.status === 200, `${p} → ${r.status}${r.status >= 500 ? " (platform/server error)" : ""}`);
}
const firstProduct = /href="\/products\/([a-z0-9-]+)"/.exec(await (await get("/products")).text())?.[1];
check(Boolean(firstProduct), `catalogue lists products${firstProduct ? ` (e.g. ${firstProduct})` : " — none found"}`);
if (firstProduct) check((await get(`/products/${firstProduct}`)).status === 200, `product page /products/${firstProduct}`);

// 2) Security headers
const h = (await get("/")).headers;
check(/script-src[^;]*'nonce-/.test(h.get("content-security-policy") ?? ""), "CSP with per-request nonce");
check(/max-age=\d{7,}/.test(h.get("strict-transport-security") ?? ""), "HSTS");
check(h.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
check(Boolean(h.get("x-frame-options")) || /frame-ancestors/.test(h.get("content-security-policy") ?? ""), "clickjacking protection");
check(!h.get("x-powered-by"), "no X-Powered-By");

// 3) SEO for the environment
const robots = await (await get("/robots.txt")).text();
const blocksAll = /^Disallow: \/\s*$/m.test(robots);
check(expectNoindex ? blocksAll : !blocksAll && /Disallow: \/admin/.test(robots), expectNoindex ? "robots.txt blocks indexing (non-production)" : "robots.txt allows indexing, blocks /admin");
const sitemap = await (await get("/sitemap.xml")).text();
const host = new URL(base).host;
check((sitemap.match(/<loc>/g) ?? []).length > 0 && [...sitemap.matchAll(/<loc>https?:\/\/([^/<]+)/g)].every((m) => m[1] === host), `sitemap uses ${host} only`);

// 4) Protected areas and endpoints
for (const p of ["/admin", "/account", "/account/downloads"]) {
  const r = await get(p);
  check(r.status === 307 && /\/login/.test(r.headers.get("location") ?? ""), `${p} requires login (${r.status})`);
}
const post = (p, init = {}) => get(p, { method: "POST", ...init });
check((await post("/api/cron/maintenance")).status === 401, "maintenance endpoint requires the secret");
check((await post("/api/email/webhook", { body: "{}", headers: { "svix-id": "x", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": "v1,forged" } })).status === 401, "email webhook rejects forged signatures");
check((await post("/api/payments/stripe/webhook", { body: "{}", headers: { "stripe-signature": "t=1,v1=forged" } })).status >= 400, "Stripe webhook rejects forged signatures");
const dl = await post("/api/downloads", { body: new URLSearchParams({ productId: "00000000-0000-0000-0000-000000000000" }) });
check([401, 403].includes(dl.status) || (dl.status >= 300 && dl.status < 400 && /login/.test(dl.headers.get("location") ?? "")), `downloads require a session (${dl.status})`);
check((await get("/api/files/download?t=forged.token")).status >= 400, "forged download token rejected");

if (platformRetries) console.log(`\n⚠ ${platformRetries} platform 5xx response(s) were retried (Cloudflare CPU limit 1102 on the Free plan, or a server error)`);
console.log(failures ? `\n✗ ${failures} check(s) failed` : "\n✓ all checks passed");
process.exit(failures ? 1 : 0);
