import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Simulates the database limiter being up, erroring, throwing and hanging. */
let mode: "ok" | "allow-false" | "error" | "throw" | "hang" = "ok";
const rpc = vi.fn(async () => {
  if (mode === "ok") return { data: true, error: null };
  if (mode === "allow-false") return { data: false, error: null };
  if (mode === "error") return { data: null, error: { message: "connection refused" } };
  if (mode === "throw") throw new Error("fetch failed");
  return new Promise(() => undefined); // never resolves
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
/** Simulated Cloudflare rate limiter binding (shared across isolates). null = not available. */
let edge: { limit: (o: { key: string }) => Promise<{ success: boolean }> } | null = null;
vi.mock("@/lib/cloudflare/binding", () => ({ edgeLimiter: () => edge }));

const { rateLimit, resetLocalRateLimits, localRateLimit, RATE_LIMITS, SENSITIVE } = await import("@/lib/security/rate-limit");

beforeEach(() => {
  mode = "ok";
  edge = null;
  rpc.mockClear();
  resetLocalRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.useRealTimers());

async function attempts(name: Parameters<typeof rateLimit>[0], n: number, id = "1.2.3.4") {
  const results: boolean[] = [];
  for (let i = 0; i < n; i++) results.push(await rateLimit(name, id));
  return results.filter(Boolean).length;
}

describe("database limiter healthy", () => {
  it("uses the database answer", async () => {
    expect(await rateLimit("login", "x")).toBe(true);
    mode = "allow-false";
    expect(await rateLimit("login", "x")).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});

describe("database limiter down", () => {
  it("covers exactly the sensitive operations", () => {
    expect([...SENSITIVE].sort()).toEqual(["checkout", "download", "license", "login", "passwordReset", "register"]);
  });

  for (const failure of ["error", "throw"] as const) {
    it(`sensitive operations do NOT fail open (${failure})`, async () => {
      mode = failure;
      // login normally allows 10 / 10 min → fallback allows 5 per isolate
      expect(await attempts("login", 20)).toBe(5);
      expect(await attempts("register", 20)).toBe(Math.floor(RATE_LIMITS.register.limit / 2));
      expect(await attempts("passwordReset", 20)).toBe(Math.floor(RATE_LIMITS.passwordReset.limit / 2));
      expect(await attempts("checkout", 50)).toBe(Math.floor(RATE_LIMITS.checkout.limit / 2));
      expect(await attempts("download", 50)).toBe(Math.floor(RATE_LIMITS.download.limit / 2));
      expect(await attempts("license", 100)).toBe(Math.floor(RATE_LIMITS.license.limit / 2));
    });
  }

  it("a hanging database times out and falls back instead of hanging the login", async () => {
    vi.useFakeTimers();
    mode = "hang";
    const p = rateLimit("login", "slow");
    await vi.advanceTimersByTimeAsync(3100);
    await expect(p).resolves.toBe(true); // first attempt allowed by the fallback
  });

  it("legitimate customers are not blocked: separate people have separate allowances", async () => {
    mode = "error";
    expect(await attempts("login", 3, "alice-ip")).toBe(3);
    expect(await attempts("login", 3, "bob-ip")).toBe(3);
    expect(await attempts("checkout", 2, "carol-ip")).toBe(2);
  });

  it("non-sensitive operations keep working (fail open)", async () => {
    mode = "throw";
    expect(await attempts("search", 500)).toBe(500);
    expect(await attempts("newsletter", 50)).toBe(50);
  });

  it("the fallback window resets", () => {
    const t0 = 1_000_000;
    expect(localRateLimit("k", 1, 60, t0)).toBe(true);
    expect(localRateLimit("k", 1, 60, t0 + 1000)).toBe(false);
    expect(localRateLimit("k", 1, 60, t0 + 61_000)).toBe(true);
  });

  it("a per-call override is respected by the fallback (download per-hour setting)", async () => {
    mode = "error";
    let ok = 0;
    for (let i = 0; i < 10; i++) if (await rateLimit("download", "u1", { limit: 4, windowSeconds: 3600 })) ok++;
    expect(ok).toBe(2);
  });

  it("with the Cloudflare limiter: a fresh isolate (empty memory) is still blocked by the shared limiter", async () => {
    mode = "error";
    const shared = new Map<string, number>();
    edge = { limit: async ({ key }) => { const n = (shared.get(key) ?? 0) + 1; shared.set(key, n); return { success: n <= 10 }; } };
    let ok = 0;
    for (let i = 0; i < 40; i++) {
      resetLocalRateLimits(); // simulate every request landing on a new Worker isolate
      if (await rateLimit("license", "1.2.3.4")) ok++;
    }
    expect(ok).toBe(10);
  });

  it("a broken Cloudflare limiter falls back to the local one (never fails open)", async () => {
    mode = "error";
    edge = { limit: async () => { throw new Error("binding error"); } };
    expect(await attempts("login", 20)).toBe(5);
  });

  it("the Cloudflare limiter is only consulted when the database limiter fails", async () => {
    const spy = vi.fn(async () => ({ success: false }));
    edge = { limit: spy };
    expect(await rateLimit("login", "healthy")).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});
