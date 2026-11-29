import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";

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
 * Fixed-window rate limit stored in Postgres so it is shared by every Worker isolate.
 * Fails open only if the database itself is unreachable (logged).
 */
export async function rateLimit(name: RateLimitName, identifier: string, override?: { limit: number; windowSeconds: number }) {
  if (!isSupabaseConfigured()) return true;
  const cfg = override ?? RATE_LIMITS[name];
  try {
    const { data, error } = await createAdminClient().rpc("check_rate_limit", {
      p_key: `${name}:${identifier}`.slice(0, 200),
      p_limit: cfg.limit,
      p_window_seconds: cfg.windowSeconds,
    });
    if (error) throw error;
    return data === true;
  } catch (err) {
    console.error("rate-limit check failed", err);
    return true;
  }
}
