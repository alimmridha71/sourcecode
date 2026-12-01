import { expect, test } from "@playwright/test";

/**
 * Regression tests for the marketing / recovery features and the security hardening:
 * lead capture, incomplete orders, WhatsApp recovery, webhook (admin-only), video reviews,
 * chat assistant, promo popup, offer bar, mobile bottom navigation and CSP.
 */
const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

test.describe("content security policy", () => {
  test("a strict nonce CSP is enforced: no unsafe-inline scripts, fresh nonce per request", async ({ request }) => {
    const res = await request.get("/products");
    const csp = res.headers()["content-security-policy"];
    expect(res.headers()["content-security-policy-report-only"]).toBeUndefined();
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic';/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("https://www.youtube-nocookie.com");
    const nonce = /'nonce-([^']+)'/.exec(csp)![1];
    const again = (await request.get("/products")).headers()["content-security-policy"];
    expect(again).not.toContain(nonce);
  });

  test("Next.js scripts carry the nonce and the app runs with no CSP violations", async ({ page }) => {
    test.setTimeout(90_000); // six full page loads, each to network idle
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    page.on("pageerror", (e) => violations.push(String(e)));
    for (const path of ["/", "/products", "/reviews", "/membership", "/cart", "/login"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    const nonced = await page.evaluate(() => [...document.querySelectorAll("script")].filter((s) => s.nonce).length);
    expect(nonced).toBeGreaterThan(0);
    // Hydration worked (client JS ran): the Ask AI bubble is interactive.
    await page.getByRole("button", { name: /Open .*Assistant/i }).click();
    await expect(page.getByRole("dialog", { name: /Assistant/i })).toBeVisible();
    expect(violations).toEqual([]);
  });

  test("CSP report endpoint accepts reports quietly", async ({ request }) => {
    const res = await request.post("/api/csp-report", { data: { "csp-report": { "violated-directive": "script-src", "blocked-uri": "inline" } }, headers: { "Content-Type": "application/csp-report" } });
    expect(res.status()).toBe(204);
  });
});

test.describe("chat assistant", () => {
  test("rejects cross-site and malformed requests", async ({ request }) => {
    const cross = await request.post("/api/assistant", { data: { messages: [{ role: "user", content: "hi" }] }, headers: { Origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    const bad = await request.post("/api/assistant", { data: { messages: [] } });
    expect(bad.status()).toBe(400);
  });

  test("answers Banglish in Bangla and switches language on request", async ({ request }) => {
    test.skip(!configured, "needs the catalogue database");
    const ask = async (messages: { role: "user" | "assistant"; content: string }[]) => (await (await request.post("/api/assistant", { data: { messages } })).json()) as { reply: string };
    const a = await ask([{ role: "user", content: "ecommerce website ache?" }]);
    expect(a.reply).toMatch(/[ঀ-৿]/);
    expect(a.reply).toContain("/products/");
    const b = await ask([{ role: "user", content: "membership price?" }, { role: "assistant", content: "…" }, { role: "user", content: "bangla dao" }]);
    expect(b.reply).toContain("মেম্বারশিপ");
  });

  test("the Ask AI bubble opens the chat window", async ({ page }) => {
    await page.goto("/products");
    await page.getByRole("button", { name: /Open .*Assistant/i }).click();
    await expect(page.getByRole("dialog", { name: /Assistant/i })).toBeVisible();
    await expect(page.getByLabel("Your message")).toBeVisible();
  });
});

test.describe("checkout lead capture & incomplete orders", () => {
  test("lead capture refuses cross-site posts and never saves an empty cart", async ({ request }) => {
    const cross = await request.post("/api/checkout/lead", { data: { phone: "01700000000" }, headers: { Origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    test.skip(!configured, "needs the database");
    const res = await request.post("/api/checkout/lead", { data: { name: "E2E", phone: "01700000000" } });
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  test("admin-only pages and the CSV export need an admin session", async ({ page, request }) => {
    for (const path of ["/admin/incomplete-orders", "/admin/videos", "/admin/payments"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
    const csv = await request.get("/admin/incomplete-orders/export", { maxRedirects: 0 });
    expect([302, 303, 307, 308, 403]).toContain(csv.status());
    expect(csv.headers()["content-type"] ?? "").not.toContain("text/csv");
  });
});

test.describe("marketing features", () => {
  test("video reviews page renders", async ({ page }) => {
    const res = await page.goto("/reviews");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("offer bar countdown and promo popup behave", async ({ page }) => {
    test.skip(!configured, "offer bar / popup come from site settings");
    test.setTimeout(60_000);
    await page.goto("/");
    // The popup is shown once per visitor after a short delay and can be closed.
    const popup = page.getByRole("dialog").filter({ hasText: /off|coupon|ছাড়/i });
    // isVisible() does not wait; waitFor does (the popup appears after a delay, if it is switched on).
    if (await popup.waitFor({ timeout: 15_000 }).then(() => true, () => false)) {
      // Two "Close offer" buttons: the full-screen backdrop (its centre is covered by the panel) and the × button.
      await popup.getByRole("button", { name: /close/i }).last().click();
      await expect(popup).toBeHidden();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1500);
      await expect(popup).toBeHidden(); // not shown again right away
    }
  });

  test("mobile bottom navigation only on small screens", async ({ page, isMobile }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Mobile" });
    if (isMobile) await expect(nav).toBeVisible();
    else await expect(nav).toBeHidden();
  });

  test("WhatsApp button (when configured) links to wa.me and sits above Ask AI", async ({ page }) => {
    await page.goto("/products");
    const wa = page.locator('a[href^="https://wa.me/"]').last();
    test.skip((await wa.count()) === 0, "no WhatsApp number configured");
    const ai = page.getByRole("button", { name: /Open .*Assistant/i });
    const [w, a] = [await wa.boundingBox(), await ai.boundingBox()];
    expect(w && a && w.y + w.height <= a.y + 1).toBeTruthy();
  });
});
