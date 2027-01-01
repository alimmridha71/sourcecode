import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { isSameOrigin, noStoreHeaders } from "@/lib/security/request";

const CallbackSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(100),
  phone: z
    .string()
    .trim()
    .min(6, "Please enter a valid phone number.")
    .max(25)
    .regex(/^[+0-9\s()-]{6,25}$/, "Please enter a valid phone number."),
  topic: z.string().trim().min(2, "Please enter a brief topic.").max(500),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: noStoreHeaders });
  }
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  if (!(await rateLimit("support", `callback:${ip}`, { limit: 6, windowSeconds: 600 }))) {
    return NextResponse.json({ error: "Too many callback requests. Please wait a few minutes." }, { status: 429, headers: noStoreHeaders });
  }

  const body = await req.json().catch(() => null);
  const parsed = CallbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input." }, { status: 400, headers: noStoreHeaders });
  }

  const { name, phone, topic } = parsed.data;
  const { error } = await createAdminClient()
    .from("audit_logs")
    .insert({
      action: "callback.pending",
      entity_type: "callback_request",
      metadata: { name, phone, topic, status: "pending" },
      ip: ip.slice(0, 64),
    });

  if (error) {
    return NextResponse.json({ error: "Could not save your request. Please call us directly." }, { status: 500, headers: noStoreHeaders });
  }

  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
