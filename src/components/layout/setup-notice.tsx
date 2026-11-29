import { isSupabaseConfigured } from "@/lib/env";

/** Visible only when the database isn't connected — makes the unconfigured state explicit. */
export function SetupNotice() {
  if (isSupabaseConfigured()) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-warning" role="status">
      <strong>Setup required:</strong> Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, then run the migrations
      (see docs/DATABASE_SETUP.md). The catalogue is empty until then.
    </div>
  );
}
