import { describe, expect, it, vi } from "vitest";
import { signToken, verifyToken } from "@/lib/security/signed-token";

const secret = "test-secret-0123456789";

describe("signed download/upload tokens", () => {
  it("round-trips a valid token", async () => {
    const t = await signToken({ k: "products/a/file.zip", n: "file.zip" }, secret, 60);
    expect(await verifyToken<{ k: string }>(t, secret)).toMatchObject({ k: "products/a/file.zip" });
  });
  it("rejects a tampered payload", async () => {
    const t = await signToken({ k: "products/a/file.zip" }, secret, 60);
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ k: "products/b/other.zip", exp: 9999999999 })).toString("base64url");
    expect(await verifyToken(`${forged}.${sig}`, secret)).toBeNull();
    // Change the first signature character to a DIFFERENT one (a fixed "x" was a no-op whenever the
    // signature already started with "x" — 1 run in 64 — which made this test flaky).
    const other = sig[0] === "x" ? "y" : "x";
    expect(await verifyToken(`${body}.${other}${sig.slice(1)}`, secret)).toBeNull();
  });
  it("rejects a signature with any single character changed", async () => {
    for (let i = 0; i < 20; i++) {
      const t = await signToken({ k: `products/a/file-${i}.zip` }, secret, 60);
      const [body, sig] = t.split(".");
      const pos = i % sig.length;
      const swapped = sig[pos] === "A" ? "B" : "A";
      expect(await verifyToken(`${body}.${sig.slice(0, pos)}${swapped}${sig.slice(pos + 1)}`, secret), `pos ${pos}`).toBeNull();
    }
  });
  it("rejects the wrong secret and garbage", async () => {
    const t = await signToken({ k: "x" }, secret, 60);
    expect(await verifyToken(t, "another-secret")).toBeNull();
    expect(await verifyToken("not-a-token", secret)).toBeNull();
    expect(await verifyToken("", secret)).toBeNull();
  });
  it("expires", async () => {
    const t = await signToken({ k: "x" }, secret, 60);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 61_000);
    expect(await verifyToken(t, secret)).toBeNull();
    vi.useRealTimers();
  });
});
