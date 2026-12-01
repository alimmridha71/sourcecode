import { test } from "@playwright/test";
import { isStaging, login, rest } from "./helpers";

/** Diagnostic only (run explicitly): loads heavy admin/customer pages a few times so `wrangler tail` can record CPU. */
test.skip(!isStaging || !process.env.CPU_PROBE, "diagnostic; set CPU_PROBE=1");

test("cpu probe", async ({ page }) => {
  test.setTimeout(300_000);
  const productId = (await rest("products?slug=eq.demo-shopnest-ecommerce&select=id")).body[0].id;
  await login(page, "STAGING_ADMIN");
  for (const path of [`/admin/products/${productId}`, "/admin", "/admin/orders", "/admin/emails", "/admin/payments"]) {
    for (let i = 0; i < 4; i++) {
      const res = await page.goto(path);
      console.log(path, res?.status());
      await page.waitForTimeout(1500);
    }
  }
});
