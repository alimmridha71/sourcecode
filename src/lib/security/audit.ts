import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import { clientIp } from "@/lib/security/request";

/** Records an administrative / security-relevant action. Never throws. */
export async function audit(actorId: string | null, action: string, entityType: string, entityId?: string | null, metadata: Record<string, unknown> = {}) {
  try {
    await createAdminClient()
      .from("audit_logs")
      .insert({ actor_id: actorId, action, entity_type: entityType, entity_id: entityId ?? null, metadata: metadata as Json, ip: await clientIp() });
  } catch (err) {
    console.error("audit log failed", err);
  }
}
