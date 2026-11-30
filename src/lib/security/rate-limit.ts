import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import { edgeLimiter } from "@/lib/cloudflare/binding";

export const RATE_LIMITS = {
  login: { limit: 10, windowSeconds: 600 },
  register: { limit: 5, windowSeconds: 3600 },
  passwordReset: { limit: 5, windowSeconds: 3600 },
  download: { limit: 30, windowSeconds: 3600 },
  checkout: { limit: 15, windowSeconds: 600 },
  coupon: { limit: 20, windowSeconds: 600 },
  newsletter: { limit: 5, windowSeconds: 3600 },
  search: { limit: 120, windowSeconds: 60 },
  support: { limit: 20, windowSeconds: 3600 },
  license: { limit: 60, windowSeconds: 3600 },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * Operations an attacker would like to hammer (credential stuffing, sign-up spam,
 * reset-mail floods, card testing, file scraping, license brute force). If the
 * shared database limiter is down, these fall back to a stricter local limiter
 * instead of failing open.
 */
export const SENSITIVE: ReadonlySet<RateLimitName> = new Set(["login", "register", "passwordReset", "checkout", "download", "license"]);

/** How much of the normal allowance the local fallback gives (per Worker isolate). */
export const FALLBACK_FRACTION = 0.5;
const DB_TIMEOUT_MS = 3000;
const MAX_LOCAL_KEYS = 5000;

type Bucket = { count: number; resetAt: number };
const local = new Map<string, Bucket>();

/**
 * Per-isolate fixed-window limiter. Only used while the database limiter is unavailable,
 * so it is deliberately simple. Each Worker isolate has its own map — an attacker spread
 * over many isolates gets a bit more, but never unlimited attempts.
 */
export function localRateLimit(key: string, limit: number, windowSeconds: number, now = Date.now()): boolean {
  if (local.size > MAX_LOCAL_KEYS) {
    for (const [k, b] of local) if (b.resetAt <= now) local.delete(k);
    if (local.size > MAX_LOCAL_KEYS) local.clear();
  }
  const b = local.get(key);
  if (!b || b.resetAt <= now) {
    local.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return limit >= 1;
  }
  b.count += 1;
  return b.count <= limit;
}

export function resetLocalRateLimits() {
  local.clear();
}

function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error("rate-limit timeout")), ms);
  });
  return Promise.race([Promise.resolve(p), timeout]).finally(() => clearTimeout(timer));
}

/**
 * Fixed-window rate limit stored in Postgres so it is shared by every Worker isolate.
 *
 * If the database limiter fails or times out:
 *  - sensitive operations (SENSITIVE) must pass BOTH the Cloudflare rate limiter (shared across
 *    instances, 10/min per key) and a per-isolate limiter at FALLBACK_FRACTION of the normal limit,
 *    so normal customers still get through but brute force is capped;
 *  - everything else (search, newsletter, coupon, support…) fails open so the shop keeps working.
 */
export async function rateLimit(name: RateLimitName, identifier: string, override?: { limit: number; windowSeconds: number }) {
  if (!isSupabaseConfigured()) return true;
  const cfg = override ?? RATE_LIMITS[name];
  const key = `${name}:${identifier}`.slice(0, 200);
  try {
    const { data, error } = await withTimeout(
      createAdminClient().rpc("check_rate_limit", { p_key: key, p_limit: cfg.limit, p_window_seconds: cfg.windowSeconds }),
      DB_TIMEOUT_MS,
    );
    if (error) throw error;
    return data === true;
  } catch (err) {
    if (!SENSITIVE.has(name)) {
      console.error(`rate-limit check failed for "${name}" (failing open: not a sensitive operation)`, err);
      return true;
    }
    console.error(`rate-limit check failed for "${name}" — using the fallback limiters`, err);
    // 1) Cloudflare's rate limiter is shared across Worker instances (10 per minute per key).
    //    Without it, every new isolate would start with a fresh in-memory counter.
    const edge = edgeLimiter();
    if (edge) {
      try {
        if (!(await edge.limit({ key })).success) return false;
      } catch (e) {
        console.error("edge rate limiter failed", e);
      }
    }
    // 2) Per-isolate window at FALLBACK_FRACTION of the normal limit.
    return localRateLimit(key, Math.max(1, Math.floor(cfg.limit * FALLBACK_FRACTION)), cfg.windowSeconds);
  }
}
