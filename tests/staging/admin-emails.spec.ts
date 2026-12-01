import { expect, test } from "@playwright/test";
import { isStaging, login, watchCsp } from "./helpers";

/** Admin → Emails on staging: the Resend setup check and the scheduled-maintenance run log render. */
test.skip(!isStaging, "staging only");

test("admin emails page shows the email setup check and the maintenance run log", async ({ page }) => {
  const violations = watchCsp(page);
  await login(page, "STAGING_ADMIN");
  await page.goto("/admin/emails");
  // Staging sends from Resend's test sender, so the setup check must say the domain is not ready (honest state).
  await expect(page.getByText("Email setup needs attention")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scheduled maintenance" })).toBeVisible();
  await expect(page.getByText("expire_access").first()).toBeVisible();
  expect(violations).toEqual([]);
});
