import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getPublicEnv, getServerEnv } from "@/lib/env";

export type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Service-role client. Bypasses RLS — use ONLY in server code after the caller's
 * authorization has been verified. The key never reaches the browser.
 */
export function createAdminClient() {
  const pub = getPublicEnv();
  if (!pub) throw new Error("Supabase is not configured.");
  const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();
  return createClient<Database>(pub.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
