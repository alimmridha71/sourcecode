import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getServerEnv } from "@/lib/env";
import { statusForEvent, verifySvix } from "@/lib/email/webhook";
import { noStoreHeaders } from "@/lib/security/request";

/**
 * Resend delivery events (delivered / bounced / complained) → email_logs.
 * Configure in Resend → Webhooks with this URL and put the signing secret in RESEND_WEBHOOK_SECRET.
 * Unsigned or wrongly signed requests are rejected with 401; nothing is written.
 */
export async function POST(req: NextRequest) {
  const body = (await req.text()).slice(0, 64 * 1024);
  const ok = await verifySvix(
    getServerEnv().RESEND_WEBHOOK_SECRET,
    { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") },
    body,
  );
  if (!ok) return NextResponse.json({ error: "invalid signature" }, { status: 401, headers: noStoreHeaders });

  let event: { type?: string; created_at?: string; data?: { email_id?: string } };
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400, headers: noStoreHeaders });
  }
  const status = statusForEvent(event.type ?? "");
  const emailId = event.data?.email_id;
  if (status && emailId) {
    const now = new Date().toISOString();
    await createAdminClient()
      .from("email_logs")
      .update({ status, last_event: event.type, last_event_at: now, ...(status === "delivered" ? { delivered_at: event.created_at ?? now } : {}) })
      .eq("provider_id", emailId);
  }
  return NextResponse.json({ received: true }, { headers: noStoreHeaders });
}
