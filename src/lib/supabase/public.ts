import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getPublicEnv } from "@/lib/env";

/** Anonymous (anon key, no session) client for public catalogue reads. RLS applies. */
export function createPublicClient() {
  const env = getPublicEnv();
  if (!env) throw new Error("Supabase is not configured.");
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
