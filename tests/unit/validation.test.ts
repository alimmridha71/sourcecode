import { describe, expect, it } from "vitest";
import { checkoutSchema, licenseActivationSchema, productSchema, registerSchema } from "@/lib/validation/schemas";
import { sanitizeFileName, sniffMatchesExtension, validateUpload } from "@/lib/cloudflare/files";
import { decideActivation } from "@/lib/licenses";
import { safeRedirectPath, slugify } from "@/lib/utils";
import { timingSafeEqualStr } from "@/lib/security/compare";

describe("checkout schema", () => {
  const good = {
    customer_name: "Rahim Uddin",
    customer_email: "Rahim@Example.com",
    customer_phone: "+8801711000000",
    payment_method: "sslcommerz",
    idempotency_key: "7d7b7c64-8d6f-4f43-8d1d-7e4c1c0a2a11",
    accept_terms: "on",
  };
  it("accepts valid input and lower-cases email", () => {
    const r = checkoutSchema.parse(good);
    expect(r.customer_email).toBe("rahim@example.com");
  });
  it("ignores client-supplied prices/totals (not part of the schema)", () => {
    const r = checkoutSchema.parse({ ...good, total: "1", price: "0", status: "paid" });
    expect(r).not.toHaveProperty("total");
    expect(r).not.toHaveProperty("status");
  });
  it("rejects unknown payment methods and missing terms", () => {
    expect(checkoutSchema.safeParse({ ...good, payment_method: "free" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...good, accept_terms: undefined }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...good, idempotency_key: "x" }).success).toBe(false);
  });
});

describe("register schema", () => {
  it("requires a reasonable password", () => {
    expect(registerSchema.safeParse({ full_name: "A B", email: "a@b.co", password: "short" }).success).toBe(false);
    expect(registerSchema.safeParse({ full_name: "A B", email: "a@b.co", password: "longenough1" }).success).toBe(true);
  });
});

describe("product schema", () => {
  const base = { title: "Thing", slug: "thing", short_description: "", description: "", product_type: "source-code", regular_price: "100", default_license: "regular", max_activations: "1", support_duration_months: "6", current_version: "1.0.0", status: "draft" };
  it("rejects sale price above regular", () => {
    expect(productSchema.safeParse({ ...base, sale_price: "200" }).success).toBe(false);
  });
  it("rejects javascript: URLs", () => {
    expect(productSchema.safeParse({ ...base, demo_url: "javascript:alert(1)" }).success).toBe(false);
  });
  it("parses list fields and FAQ", () => {
    const r = productSchema.parse({ ...base, tech_stack: "Laravel, MySQL", faq: "Q1 | A1\nbad line" });
    expect(r.tech_stack).toEqual(["Laravel", "MySQL"]);
    expect(r.faq).toEqual([{ q: "Q1", a: "A1" }]);
  });
});

describe("uploads", () => {
  it("validates extension and size", () => {
    expect(validateUpload("source", "app.zip", 1000).ok).toBe(true);
    expect(validateUpload("source", "evil.exe", 1000).ok).toBe(false);
    expect(validateUpload("source", "app.apk", 1000).ok).toBe(false);
    for (const f of ["book.epub", "template.docx", "kit.psd", "font.woff2", "lesson.mp4", "pack.fig"]) expect(validateUpload("source", f, 1000).ok).toBe(true);
    expect(validateUpload("image", "x.png", 10 * 1024 * 1024).ok).toBe(false);
    expect(validateUpload("source", "a.zip", 0).ok).toBe(false);
  });
  it("sanitizes file names (no paths)", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("my file (1).zip")).toBe("my-file-1-.zip");
  });
  it("detects renamed files by magic bytes", () => {
    expect(sniffMatchesExtension("zip", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
    expect(sniffMatchesExtension("zip", new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBe(false);
  });
});

describe("licenses", () => {
  const lic = { status: "active" as const, expires_at: null, max_activations: 1, activations: [] as { domain: string; deactivated_at: string | null }[] };
  it("activates within the limit and blocks beyond it", () => {
    expect(decideActivation(lic, "a.com")).toMatchObject({ ok: true, already: false });
    expect(decideActivation({ ...lic, activations: [{ domain: "a.com", deactivated_at: null }] }, "b.com")).toEqual({ ok: false, reason: "limit_reached" });
    expect(decideActivation({ ...lic, activations: [{ domain: "a.com", deactivated_at: null }] }, "a.com")).toMatchObject({ ok: true, already: true });
    expect(decideActivation({ ...lic, activations: [{ domain: "a.com", deactivated_at: "2026-01-01" }] }, "b.com").ok).toBe(true);
  });
  it("rejects revoked/expired licenses", () => {
    expect(decideActivation({ ...lic, status: "revoked" }, "a.com")).toEqual({ ok: false, reason: "revoked" });
    expect(decideActivation({ ...lic, expires_at: "2020-01-01" }, "a.com")).toEqual({ ok: false, reason: "expired" });
  });
  it("normalises domains in the activation schema", () => {
    const r = licenseActivationSchema.parse({ license_key: "sh-ABCDE-12345-ABCDE-12345", domain: "https://www.Example.com/path" });
    expect(r.domain).toBe("example.com");
    expect(licenseActivationSchema.safeParse({ license_key: "bad", domain: "x.com" }).success).toBe(false);
  });
});

describe("utils", () => {
  it("prevents open redirects", () => {
    expect(safeRedirectPath("/account/orders")).toBe("/account/orders");
    expect(safeRedirectPath("//evil.com")).toBe("/account");
    expect(safeRedirectPath("https://evil.com")).toBe("/account");
    expect(safeRedirectPath("/\\evil.com")).toBe("/account");
  });
  it("slugifies", () => expect(slugify("Hello, Wörld! 2.0")).toBe("hello-world-2-0"));
  it("compares secrets in constant time", () => {
    expect(timingSafeEqualStr("abc", "abc")).toBe(true);
    expect(timingSafeEqualStr("abc", "abd")).toBe(false);
    expect(timingSafeEqualStr("abc", "abcd")).toBe(false);
  });
});
