import { expect, test } from "@playwright/test";
import { env, isStaging, login, rest, watchCsp } from "./helpers";

/**
 * STAGING ONLY — new features through the real UI (staging Supabase + staging Worker build):
 * review management, video management, incomplete orders + WhatsApp + CSV, n8n webhook settings,
 * payment review queue. Also checks that the enforced CSP causes no violations on admin pages.
 * Runs after r2-journey.spec.ts (the staging customer owns demo-shopnest-ecommerce).
 */
test.skip(!isStaging, "staging environment not configured");
test.describe.configure({ mode: "serial" });

const SLUG = "demo-shopnest-ecommerce";
const BODY = `Staging review ${Date.now().toString(36)} — works great.`;

test("review management: verified purchaser reviews, admin approves, edit goes back to moderation", async ({ page }) => {
  const product = (await rest(`products?slug=eq.${SLUG}&select=id`)).body[0].id;
  await rest(`reviews?product_id=eq.${product}&user_id=eq.${env.STAGING_CUSTOMER_ID}`, { method: "DELETE" });
  // Self-contained: other staging suites reset this customer's entitlement, so make sure the customer is a
  // verified purchaser (an active purchase entitlement tied to one of their paid orders) before reviewing.
  const ents = await rest(`entitlements?user_id=eq.${env.STAGING_CUSTOMER_ID}&product_id=eq.${product}&source=eq.purchase&status=eq.active&select=id`);
  if (!ents.body?.length) {
    const paid = await rest(`orders?user_id=eq.${env.STAGING_CUSTOMER_ID}&status=eq.paid&select=id&order=created_at.desc&limit=1`);
    const created = await rest("entitlements", { method: "POST", body: JSON.stringify({ user_id: env.STAGING_CUSTOMER_ID, product_id: product, source: "purchase", order_id: paid.body[0].id }) });
    expect(created.status).toBe(201);
  }

  await login(page, "STAGING_CUSTOMER");
  await page.goto(`/products/${SLUG}`);
  await page.getByLabel("Title", { exact: true }).fill("Solid starter");
  await page.getByRole("textbox", { name: "Review", exact: true }).fill(BODY);
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect.poll(async () => (await rest(`reviews?body=eq.${encodeURIComponent(BODY)}&select=status,reviewer_name,is_demo`)).body[0]?.status, { timeout: 20_000 }).toBe("pending");
  const row = (await rest(`reviews?body=eq.${encodeURIComponent(BODY)}&select=id,reviewer_name,is_demo`)).body[0];
  expect(row.is_demo).toBe(false);

  const problems = watchCsp(page);
  await login(page, "STAGING_ADMIN");
  await page.goto("/admin/reviews?status=pending");
  const item = page.locator("li, div").filter({ hasText: BODY }).last();
  await item.getByRole("button", { name: "approve" }).click();
  await expect.poll(async () => (await rest(`reviews?id=eq.${row.id}&select=status`)).body[0].status, { timeout: 20_000 }).toBe("approved");

  await page.context().clearCookies();
  await page.goto(`/products/${SLUG}`);
  await expect(page.getByText(BODY)).toBeVisible();

  // Customer edits → back to moderation (database trigger), and disappears from the public page.
  await login(page, "STAGING_CUSTOMER");
  await page.goto(`/products/${SLUG}`);
  await page.getByRole("textbox", { name: "Review", exact: true }).fill(`${BODY} (edited)`);
  await page.getByRole("button", { name: "Submit review" }).click();
  await expect.poll(async () => (await rest(`reviews?id=eq.${row.id}&select=status,body`)).body[0].status, { timeout: 20_000 }).toBe("pending");
  expect(problems).toEqual([]);
});

test("video management: admin adds a YouTube video, it shows on /reviews with a working embed", async ({ page }) => {
  const title = `Staging setup guide ${Date.now().toString(36)}`;
  const problems = watchCsp(page);
  await login(page, "STAGING_ADMIN");
  await page.goto("/admin/videos");
  await page.getByLabel("YouTube link").first().fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByLabel("Title").first().fill(title);
  await page.getByRole("button", { name: "Add video" }).click();
  await expect.poll(async () => (await rest(`video_reviews?title=eq.${encodeURIComponent(title)}&select=youtube_id`)).body[0]?.youtube_id, { timeout: 20_000 }).toBe("dQw4w9WgXcQ");

  await page.context().clearCookies();
  await page.goto("/reviews");
  await expect(page.getByText(title)).toBeVisible();
  expect(problems).toEqual([]);
  await rest(`video_reviews?title=eq.${encodeURIComponent(title)}`, { method: "DELETE" });
});

test("incomplete orders: converted leads, WhatsApp link, CSV export, webhook test needs a URL", async ({ page }) => {
  const problems = watchCsp(page);
  await login(page, "STAGING_ADMIN");
  await page.goto("/admin/incomplete-orders?tab=converted");
  await expect(page.getByRole("heading", { name: "Incomplete orders" })).toBeVisible();
  await expect(page.getByText("01711111111").first()).toBeVisible();
  const wa = page.locator('a[href^="https://wa.me/8801711111111"]').first();
  await expect(wa).toBeVisible();
  expect(decodeURIComponent((await wa.getAttribute("href"))!)).toContain("আসসালামু আলাইকুম");

  const csv = await page.request.get("/admin/incomplete-orders/export");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("01711111111");

  await page.goto("/admin/incomplete-orders");
  await page.getByRole("button", { name: "Send test lead" }).click();
  await expect(page.getByText(/Add a webhook_url first/)).toBeVisible({ timeout: 20_000 });
  expect(problems).toEqual([]);
});

test("payment review queue: open items are listed and an admin can close one", async ({ page }) => {
  const open = (await rest("payment_reviews?status=eq.open&select=id&order=created_at.desc")).body as { id: string }[];
  test.skip(open.length === 0, "no open items (run payments.staging.test.ts first)");
  const problems = watchCsp(page);
  await login(page, "STAGING_ADMIN");
  await page.goto("/admin/payments");
  await expect(page.getByRole("heading", { name: /Payment review queue/ })).toBeVisible();
  await expect(page.getByText(`${open.length} open`)).toBeVisible();
  const first = page.locator("#review-queue li").first();
  await first.getByText("Close this item").click();
  await first.getByLabel("What did you do?").fill("Staging test: refunded in sandbox dashboard");
  await first.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await rest("payment_reviews?status=eq.open&select=id")).body.length, { timeout: 20_000 }).toBe(open.length - 1);
  expect(problems).toEqual([]);
});
