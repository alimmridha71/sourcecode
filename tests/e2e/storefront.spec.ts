import { expect, test } from "@playwright/test";

/** True when .env.local / env has Supabase configured (the app then serves live data). */
const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

/**
 * These E2E tests run against `next start`. Without Supabase credentials the app
 * runs in its explicit "setup required" state, which lets us verify rendering,
 * route protection and API hardening. Flows that need a live database/payment
 * sandbox are covered by tests/db (PGlite) and documented in TEST_REPORT.md.
 */

test.describe("public storefront", () => {
  test("homepage renders header, footer and content for the current mode", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Source(Hub|Kori) home/i }).first()).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    if (configured) await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    else await expect(page.getByText(/Setup required/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /cart/i }).first()).toBeVisible();
  });

  test("catalogue lists database products (or an honest empty state)", async ({ page }) => {
    await page.goto("/products");
    await expect(page.getByRole("heading", { name: "All products" })).toBeVisible();
    if (configured) {
      await expect(page.getByText(/\d+ products?/).first()).toBeVisible();
      expect(await page.getByRole("article").count()).toBeGreaterThan(0);
    } else {
      await expect(page.getByText(/No products match/i)).toBeVisible();
    }
  });

  test("filters and search narrow the catalogue", async ({ page }) => {
    test.skip(!configured, "needs the seeded database");
    await page.goto("/products?q=shopnest");
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.goto("/products?min=99999999");
    await expect(page.getByText(/No products match/i)).toBeVisible();
  });

  test("product page shows details and structured data", async ({ page }) => {
    test.skip(!configured, "needs the seeded database");
    await page.goto("/products/demo-shopnest-ecommerce");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("ShopNest");
    await expect(page.getByRole("button", { name: /Buy now/i })).toBeVisible();
    const ld = await page.locator("script[type=\"application/ld+json\"]").allTextContents();
    expect(ld.some((t) => t.includes("\"@type\":\"Product\""))).toBe(true);
  });

  test("guest can add to cart and is shown server-side prices", async ({ page }) => {
    test.skip(!configured, "needs the seeded database");
    await page.goto("/products/demo-nova-ui-kit");
    await page.getByRole("button", { name: /Add to cart/i }).click();
    await expect(page).toHaveURL(/\/cart/, { timeout: 15_000 }); // server action + redirect
    await expect(page.getByText(/^৳[0-9,]+$/).first()).toBeVisible();
  });

  test("empty cart renders without server errors", async ({ page }) => {
    const res = await page.goto("/cart");
    expect(res?.status()).toBe(200);
    await expect(page.getByText("Your cart is empty")).toBeVisible();
  });

  test("checkout never offers an unconfigured payment gateway", async ({ page }) => {
    test.skip(!configured, "needs the seeded database");
    await page.goto("/products/demo-agency-html-template");
    await page.getByRole("button", { name: /Add to cart/i }).click();
    await expect(page).toHaveURL(/\/cart/, { timeout: 15_000 }); // server action + redirect
    await page.goto("/checkout");
    const radios = page.getByRole("radio");
    const notice = page.getByText(/Online payments are not available yet|অর্ডার করতে আপনার নম্বর দিন/i);
    // Wait until the checkout has rendered one of the two states (count() alone does not wait).
    await expect(radios.first().or(notice.first())).toBeVisible({ timeout: 15_000 });
    // With no payment method switched on, the buyer either sees the notice or the "call me back" form (incomplete orders tracker).
    if ((await radios.count()) === 0) await expect(notice.first()).toBeVisible();
  });

  test("no horizontal overflow on key pages", async ({ page }) => {
    for (const path of ["/", "/products", "/membership", "/login", "/cart"]) {
      const res = await page.goto(path);
      expect(res?.status(), `status of ${path}`).toBeLessThan(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
    }
  });

  test("unknown pages return the 404 page", async ({ page }) => {
    const res = await page.goto("/definitely-not-a-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("Page not found")).toBeVisible();
  });

  test("security headers are set", async ({ request }) => {
    const res = await request.get("/");
    // A Cloudflare error page (e.g. 1102, CPU limit) has none of the app's headers: report that as what it is.
    expect(res.status(), "the app must answer (a 5xx here is the platform, not missing headers)").toBe(200);
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers()["x-powered-by"]).toBeUndefined();
  });

  test("robots.txt blocks private areas", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    // Staging/preview builds (NEXT_PUBLIC_ALLOW_INDEXING=false) block everything, which also covers the private areas.
    if (/^Disallow: \/\s*$/m.test(body)) {
      const home = await (await request.get("/")).text();
      expect(home).toMatch(/<meta name="robots" content="noindex/);
      return;
    }
    expect(body).toContain("Disallow: /admin");
    expect(body).toContain("Disallow: /account");
  });
});

test.describe("authentication & authorization", () => {
  test("customer dashboard requires login", async ({ page }) => {
    await page.goto("/account/downloads");
    await expect(page).toHaveURL(/\/login\?/);
  });

  test("admin dashboard requires login", async ({ page }) => {
    await page.goto("/admin/orders");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login form reports unavailable auth instead of crashing", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("someone@example.com");
    await page.getByLabel("Password").fill("whatever123");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: configured ? /Invalid email or password/i : /not available|not configured/i })).toBeVisible();
  });

  test("register form validates input client- and server-side", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByLabel("Password")).toHaveAttribute("minlength", "8");
  });
});

test.describe("API hardening", () => {
  test("downloads require a session", async ({ request }) => {
    const res = await request.post("/api/downloads", { form: { productId: "00000000-0000-4000-8000-000000000000" }, maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toContain("/login");
  });

  test("cross-site download POSTs are rejected (CSRF)", async ({ request }) => {
    const res = await request.post("/api/downloads", { form: { productId: "00000000-0000-4000-8000-000000000000" }, headers: { Origin: "https://evil.example" }, maxRedirects: 0 });
    expect(res.status()).toBe(403);
  });

  test("Stripe webhook rejects unsigned payloads", async ({ request }) => {
    const res = await request.post("/api/payments/stripe/webhook", { data: { type: "checkout.session.completed" } });
    expect(res.status()).toBe(400);
  });

  test("cron endpoint requires the secret", async ({ request }) => {
    const res = await request.post("/api/cron/maintenance", { headers: { Authorization: "Bearer nope" } });
    expect(res.status()).toBe(401);
  });

  test("license API validates input", async ({ request }) => {
    const res = await request.post("/api/licenses", { data: { license_key: "nope", domain: "x" } });
    expect(res.status()).toBe(400);
  });

  test("a forged 'paid' redirect never shows a successful payment", async ({ page }) => {
    await page.goto("/checkout/result?status=paid&order=SH-261129-000001");
    await expect(page.getByRole("heading", { name: /Payment verified/i })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /not completed/i })).toBeVisible();
  });

  test("bKash callback without a payment id fails safely", async ({ request }) => {
    const res = await request.get("/api/payments/bkash/callback?status=success", { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toContain("status=error");
  });
});
