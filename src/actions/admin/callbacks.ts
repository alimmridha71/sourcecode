"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminFormAction, str, uuid } from "@/actions/admin/helpers";

const ALLOWED_STATUS = ["pending", "called", "resolved"] as const;

export const updateCallbackStatusAction = adminFormAction(async (_admin, fd) => {
  const id = uuid(fd, "id");
  const status = str(fd, "status") as (typeof ALLOWED_STATUS)[number];
  if (!ALLOWED_STATUS.includes(status)) throw new Error("Invalid status");
  const db = createAdminClient();
  const { data: row } = await db.from("audit_logs").select("metadata").eq("id", id).eq("entity_type", "callback_request").maybeSingle();
  if (!row) return;
  const meta = (row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata : {}) as Record<string, unknown>;
  await db
    .from("audit_logs")
    .update({
      action: `callback.${status}`,
      metadata: { ...meta, status, updated_at: new Date().toISOString() },
    })
    .eq("id", id);
  revalidatePath("/admin/callbacks");
});

export const deleteCallbackAction = adminFormAction(async (_admin, fd) => {
  const id = uuid(fd, "id");
  await createAdminClient().from("audit_logs").delete().eq("id", id).eq("entity_type", "callback_request");
  revalidatePath("/admin/callbacks");
});
