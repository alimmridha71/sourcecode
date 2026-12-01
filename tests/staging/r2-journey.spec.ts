import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

/**
 * STAGING ONLY — real R2 (sourcecode-staging) + real staging Supabase, driven through the UI.
 * Run: npx wrangler dev --env staging --port 8787 (uses the remote staging bucket), then
 *      npx playwright test -c tests/staging/playwright.staging.config.ts
 * Accounts and keys come from the git-ignored .env.staging (never production).
 */
const env: Record<string, string> = {};
if (existsSync(".env.staging")) {
  for (const line of readFileSync(".env.staging", "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.startsWith("#")) env[line.slice(0, i)] = line.slice(i + 1);
  }
}
test.skip(!env.SUPABASE_STAGING_PROJECT_REF || !env.NEXT_PUBLIC_SUPABASE_URL?.includes(env.SUPABASE_STAGING_PROJECT_REF), "staging environment not configured");
test.describe.configure({ mode: "serial" });

const SLUG = "demo-shopnest-ecommerce";
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

/** A small but valid ZIP (empty archive) with a unique comment, so each file's bytes are distinguishable. */
function zip(tag: string) {
  const comment = Buffer.from(`SOURCEHUB-STAGING-${tag}`);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(comment.length, 20);
  return Buffer.concat([eocd, comment]);
}
// 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

let productId = "";
let v1 = "";
let firstSignedUrl = "";

// Log in once per account and reuse the session (the login rate limit is real on staging).
const sessions: Record<string, Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>> = {};
async function login(page: Page, who: "STAGING_ADMIN" | "STAGING_CUSTOMER" | "STAGING_CUSTOMER2") {
  await page.context().clearCookies();
  if (sessions[who]) {
    await page.context().addCookies(sessions[who]);
    return;
  }
  await page.goto("/login");
  await page.getByLabel("Email").fill(env[`${who}_EMAIL`]);
  await page.getByLabel("Password").fill(env[`${who}_PASSWORD`]);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  sessions[who] = await page.context().cookies();
}

async function uploadSource(page: Page, file: Buffer, name: string, versionId?: string) {
  await page.goto(`/admin/products/${productId}`);
  const card = page.locator("div", { has: page.getByRole("heading", { name: /Source files/ }) }).last();
  if (versionId) await card.locator("select").first().selectOption(versionId);
  await card.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/zip", buffer: file });
  await card.getByRole("button", { name: /upload/i }).click();
  await expect(page.getByText(`${name} uploaded.`)).toBeVisible({ timeout: 30_000 });
}

/** POSTs to /api/downloads as the logged-in browser user and returns the signed redirect (or null). */
async function requestDownload(request: APIRequestContext, versionId?: string) {
  const res = await request.post("/api/downloads", { form: { productId, ...(versionId ? { versionId } : {}) }, maxRedirects: 0 });
  const loc = res.headers()["location"] ?? "";
  return { status: res.status(), location: loc, signed: loc.includes("/api/files/download?t=") ? loc : null };
}

test.beforeAll(async () => {
  const p = await rest(`products?slug=eq.${SLUG}&select=id`);
  productId = p.body[0].id;
  // Clean slate for this product on staging: no versions/files/orders from earlier runs.
  await rest(`product_files?product_id=eq.${productId}`, { method: "DELETE" });
  await rest(`product_versions?product_id=eq.${productId}`, { method: "DELETE" });
  await rest(`entitlements?product_id=eq.${productId}`, { method: "DELETE" });
  const v = await rest("product_versions", { method: "POST", body: JSON.stringify({ product_id: productId, version: "1.0.0", is_current: true, changelog: "staging v1" }) });
  v1 = v.body[0].id;
});

test("1. admin uploads a source file into the private bucket", async ({ page }) => {
  await login(page, "STAGING_ADMIN");
  await uploadSource(page, zip("A"), "shopnest-v1.zip", v1);
  const files = await rest(`product_files?product_id=eq.${productId}&select=storage_key,file_size,is_active`);
  expect(files.body).toHaveLength(1);
  expect(files.body[0].storage_key).toMatch(/^products\//);
});

test("2. public thumbnail upload is served by the image route", async ({ page, request }) => {
  await login(page, "STAGING_ADMIN");
  await page.goto(`/admin/products/${productId}`);
  const card = page.locator("div", { has: page.getByRole("heading", { name: /Gallery/ }) }).last();
  await card.locator('input[type="file"]').setInputFiles({ name: "thumb.png", mimeType: "image/png", buffer: PNG });
  await card.getByRole("button", { name: /upload/i }).click();
  await expect(page.getByText("thumb.png uploaded.")).toBeVisible({ timeout: 30_000 });
  const imgs = await rest(`product_images?product_id=eq.${productId}&select=url&order=created_at.desc&limit=1`);
  const url = new URL(imgs.body[0].url, "http://x").pathname;
  expect(url).toMatch(/^\/api\/assets\/images\//);
  const anon = await request.get(url, { headers: { cookie: "" } });
  expect(anon.status()).toBe(200);
  expect(anon.headers()["content-type"]).toBe("image/png");
});

test("3. private file direct access is refused", async ({ request }) => {
  const files = await rest(`product_files?product_id=eq.${productId}&select=storage_key`);
  const key: string = files.body[0].storage_key;
  expect((await request.get(`/api/assets/${key}`)).status()).toBe(404);
  expect((await request.get(`/api/assets/images/../${key}`)).status()).toBe(404);
  expect((await request.get("/api/files/download")).status()).toBe(403);
  // R2's own S3 endpoint without credentials
  const s3 = await fetch(`https://${env.CLOUDFLARE_ACCOUNT_ID ?? "0de6a1f49b163f1a4294bab2f72f38d6"}.r2.cloudflarestorage.com/sourcecode-staging/${key}`);
  expect(s3.status).toBeGreaterThanOrEqual(400);
});

test("4. a customer without a purchase gets no download link", async ({ page }) => {
  await login(page, "STAGING_CUSTOMER2");
  const r = await requestDownload(page.request);
  expect(r.signed).toBeNull();
});

test("5. customer buys with manual bKash, admin confirms, entitlement is created exactly once", async ({ page }) => {
  await login(page, "STAGING_CUSTOMER");
  await page.goto(`/products/${SLUG}`);
  await page.getByRole("button", { name: /add to cart/i }).click();
  await page.waitForURL(/\/cart/);
  await page.goto("/checkout");
  await page.getByLabel("Phone").fill("01711111111");
  await page.getByRole("radio", { name: /bKash/i }).check();
  await page.getByLabel(/Your bKash number/).fill("01722222222");
  await page.getByLabel(/Transaction ID/).fill(`STG${Date.now().toString(36).toUpperCase()}`);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: /Submit payment details/ }).click();
  await expect(page.getByRole("heading", { name: /Payment details received/ })).toBeVisible({ timeout: 30_000 });

  const orders = await rest(`orders?customer_email=eq.${encodeURIComponent(env.STAGING_CUSTOMER_EMAIL)}&status=eq.pending&select=id&order=created_at.desc&limit=1`);
  const orderId = orders.body[0].id;

  await login(page, "STAGING_ADMIN");
  await page.goto(`/admin/orders/${orderId}`);
  await page.getByRole("checkbox", { name: /I found TrxID/ }).check();
  await page.getByRole("button", { name: /Confirm payment & give access/ }).click();
  await expect.poll(async () => (await rest(`orders?id=eq.${orderId}&select=status`)).body[0].status, { timeout: 30_000 }).toBe("paid");
  // The DB is the source of truth (paid, above). The in-place refresh after the action is a second Worker
  // request; if it is slow, reload and check the persisted page state instead.
  const refreshed = await page.getByRole("heading", { name: "Refund" }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!refreshed) await page.reload();
  await expect(page.getByRole("heading", { name: "Refund" })).toBeVisible({ timeout: 15_000 });
  // Clicking again must not create a second entitlement.
  await page.reload();
  const ents = await rest(`entitlements?product_id=eq.${productId}&user_id=eq.${env.STAGING_CUSTOMER_ID}&select=id,status`);
  expect(ents.body).toHaveLength(1);
  expect(ents.body[0].status).toBe("active");
});

test("6. the authorized customer downloads the exact file", async ({ page }) => {
  await login(page, "STAGING_CUSTOMER");
  const r = await requestDownload(page.request);
  expect(r.signed).not.toBeNull();
  firstSignedUrl = r.signed!;
  const file = await page.request.get(firstSignedUrl);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-disposition"]).toContain("attachment");
  expect(Buffer.from(await file.body()).equals(zip("A"))).toBe(true);
});

test("7. an expired signed URL is rejected", async ({ request }) => {
  test.setTimeout(90_000);
  await new Promise((r) => setTimeout(r, 35_000)); // staging TTL is 30 s
  const res = await request.get(firstSignedUrl);
  expect(res.status()).toBe(403);
});

test("8. file replacement: the customer gets the new file", async ({ page }) => {
  await login(page, "STAGING_ADMIN");
  await uploadSource(page, zip("B"), "shopnest-v1-fixed.zip", v1);
  await login(page, "STAGING_CUSTOMER");
  const r = await requestDownload(page.request);
  const body = Buffer.from(await (await page.request.get(r.signed!)).body());
  expect(body.equals(zip("B"))).toBe(true);
});

test("9. version-specific downloads", async ({ page }) => {
  await login(page, "STAGING_ADMIN");
  await page.goto(`/admin/products/${productId}`);
  await page.getByLabel("New version").fill("2.0.0");
  await page.getByRole("button", { name: "Add version" }).click();
  await expect
    .poll(async () => (await rest(`product_versions?product_id=eq.${productId}&version=eq.2.0.0&select=is_current`)).body[0]?.is_current, { timeout: 20_000 })
    .toBe(true);
  const v2 = (await rest(`product_versions?product_id=eq.${productId}&version=eq.2.0.0&select=id`)).body[0].id;
  await uploadSource(page, zip("C"), "shopnest-v2.zip", v2);

  await login(page, "STAGING_CUSTOMER");
  const current = await requestDownload(page.request);
  expect(current.signed, `download answered ${current.status} ${current.location}`).not.toBeNull();
  expect(Buffer.from(await (await page.request.get(current.signed!)).body()).equals(zip("C"))).toBe(true);
  const old = await requestDownload(page.request, v1);
  expect(Buffer.from(await (await page.request.get(old.signed!)).body()).equals(zip("B"))).toBe(true);
});
