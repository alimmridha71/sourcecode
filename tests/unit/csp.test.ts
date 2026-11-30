import { describe, expect, it } from "vitest";
import { buildCsp, makeNonce } from "@/lib/security/csp";

const parse = (csp: string) =>
  Object.fromEntries(
    csp.split("; ").map((d) => {
      const [k, ...v] = d.split(" ");
      return [k, v];
    }),
  );

describe("content security policy", () => {
  const nonce = "abcDEF0123456789abcdEF==";
  const opts = { nonce, supabaseUrl: "https://abc.supabase.co" };

  it("scripts need the per-request nonce: no unsafe-inline, no unsafe-eval in production", () => {
    const p = parse(buildCsp(opts));
    expect(p["script-src"]).toEqual(["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]);
    expect(buildCsp(opts)).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(buildCsp(opts)).not.toContain("'unsafe-eval'");
  });

  it("locks down objects, framing, base URI and outside connections", () => {
    const p = parse(buildCsp(opts));
    expect(p["default-src"]).toEqual(["'self'"]);
    expect(p["object-src"]).toEqual(["'none'"]);
    expect(p["base-uri"]).toEqual(["'self'"]);
    expect(p["frame-ancestors"]).toEqual(["'self'"]);
    expect(p["connect-src"]).toEqual(["'self'"]);
    expect(p).toHaveProperty("upgrade-insecure-requests");
  });

  it("keeps required integrations working: YouTube embeds, payment + auth redirects, images", () => {
    const p = parse(buildCsp(opts));
    expect(p["frame-src"]).toEqual(expect.arrayContaining(["https://www.youtube-nocookie.com"]));
    expect(p["form-action"]).toEqual(
      expect.arrayContaining(["'self'", "https://checkout.stripe.com", "https://*.sslcommerz.com", "https://*.bka.sh", "https://abc.supabase.co", "https://accounts.google.com"]),
    );
    expect(p["img-src"]).toEqual(expect.arrayContaining(["'self'", "https:", "data:"]));
  });

  it("reporting is opt-in", () => {
    expect(buildCsp(opts)).not.toContain("report-uri");
    expect(parse(buildCsp({ ...opts, reportUri: "/api/csp-report" }))["report-uri"]).toEqual(["/api/csp-report"]);
  });

  it("dev mode allows hot reload only in dev", () => {
    expect(buildCsp({ nonce, dev: true })).toContain("'unsafe-eval'");
    expect(buildCsp({ nonce, dev: true })).toContain("ws:");
    expect(buildCsp({ nonce, dev: false })).not.toContain("ws:");
  });

  it("nonces are fresh random base64 values", () => {
    const a = makeNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(makeNonce()).not.toBe(a);
  });

  it("ignores a malformed Supabase URL", () => {
    expect(buildCsp({ nonce, supabaseUrl: "not a url" })).not.toContain("not a url");
  });
});
