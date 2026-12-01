import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";

/**
 * REAL email tests on STAGING: real Resend API, real staging database (email_logs).
 * Recipients are Resend's own test inboxes (delivered@resend.dev), so no person receives mail.
 * Sender: onboarding@resend.dev (no verified domain on the account yet).
 */
vi.mock("@/lib/data/settings", () => ({ getSettings: async () => ({ brand: { name: "SourceHub Staging" } }) }));
const { sendEmail, checkEmailSetup } = await import("@/lib/email/send");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const run = Date.now().toString(36);
const hasResend = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

describe.skipIf(!hasResend)("REAL Resend delivery on staging", () => {
  it("sends a real email through Resend and logs it as sent with a provider id", async () => {
    const r = await sendEmail("delivered@resend.dev", { template: "payment_failed", data: { name: "Test", orderNumber: `STG-${run}`, url: "https://sourcehub-staging.flixbangla.workers.dev/cart" } }, { dedupeKey: `staging-test:${run}:1` });
    expect(r.ok).toBe(true);
    const { data } = await db.from("email_logs").select("status, provider_id, attempts").eq("dedupe_key", `staging-test:${run}:1`).single();
    expect(data?.status).toBe("sent");
    expect(data?.provider_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("exactly once: the same event key does not send a second email", async () => {
    const key = `staging-test:${run}:2`;
    const tpl = { template: "admin_payment_review", data: { orderNumber: `STG-${run}`, reason: "test", provider: "staging", url: "https://x" } } as const;
    expect((await sendEmail("delivered@resend.dev", tpl, { dedupeKey: key })).ok).toBe(true);
    expect(await sendEmail("delivered@resend.dev", tpl, { dedupeKey: key })).toMatchObject({ duplicate: true });
    const { data } = await db.from("email_logs").select("id").eq("dedupe_key", key);
    expect(data).toHaveLength(1);
  });

  it("every customer-facing template renders and is accepted by Resend", async () => {
    const url = "https://sourcehub-staging.flixbangla.workers.dev/account";
    const templates = [
      { template: "welcome", data: { name: "Test", url } },
      { template: "order_confirmation", data: { name: "Test", orderNumber: "SH-T", total: "৳1,800", items: ["ShopNest"], url } },
      { template: "payment_confirmation", data: { name: "Test", orderNumber: "SH-T", total: "৳1,800", method: "bkash", url } },
      { template: "download_available", data: { name: "Test", products: ["ShopNest"], url } },
      { template: "membership_activated", data: { name: "Test", plan: "Lifetime", expires: "Lifetime", url } },
      { template: "membership_expiring", data: { name: "Test", plan: "Monthly", expires: "1 Jan 2027", url } },
      { template: "refund_confirmation", data: { name: "Test", orderNumber: "SH-T", amount: "৳500" } },
      { template: "ticket_created", data: { name: "Test", ticketNumber: "TK-T", subject: "Help", url } },
      { template: "ticket_update", data: { name: "Test", ticketNumber: "TK-T", subject: "Help", message: "Reply", url } },
      { template: "admin_new_ticket", data: { ticketNumber: "TK-T", subject: "Help", priority: "normal", customer: "c@example.com", url } },
      { template: "admin_payment_review_digest", data: { open: 2, url } },
      { template: "admin_maintenance_failure", data: { job: "stale_leads", runKey: "2026-12-01", error: "test", url } },
    ] as const;
    for (const [i, tpl] of templates.entries()) {
      const r = await sendEmail("delivered@resend.dev", tpl as never, { dedupeKey: `staging-test:${run}:tpl${i}` });
      expect(r.ok, tpl.template).toBe(true);
      await new Promise((res) => setTimeout(res, 600)); // Resend's default rate limit is 2 requests/second
    }
  });

  it("setup check reports the real state of the sending domain", async () => {
    const s = await checkEmailSetup();
    expect(s.domain).toBe("resend.dev");
    // No own domain is added to the Resend account yet, so the check must NOT report ready.
    expect(s.ok).toBe(false);
    expect(s.problems.join(" ")).toMatch(/not added in Resend|not "verified"|verified/);
  });
});
