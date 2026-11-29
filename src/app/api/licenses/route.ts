import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decideActivation } from "@/lib/licenses";
import { rateLimit } from "@/lib/security/rate-limit";
import { licenseActivationSchema } from "@/lib/validation/schemas";
import { noStoreHeaders } from "@/lib/security/request";

/**
 * License verification/activation API for installed products.
 * POST { license_key, domain, action: "activate" | "deactivate" | "check" }
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "anon";
  if (!(await rateLimit("license", ip))) return NextResponse.json({ valid: false, error: "rate_limited" }, { status: 429, headers: noStoreHeaders });

  const body = await req.json().catch(() => null);
  const parsed = licenseActivationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ valid: false, error: "invalid_request" }, { status: 400, headers: noStoreHeaders });
  const { license_key, domain, action } = parsed.data;

  const db = createAdminClient();
  const { data: lic } = await db.from("licenses").select("id, status, expires_at, max_activations, products(slug), license_activations(id, domain, deactivated_at)").eq("license_key", license_key).maybeSingle();
  // Same response for unknown keys and wrong keys: no enumeration.
  if (!lic) return NextResponse.json({ valid: false, error: "invalid_license" }, { status: 404, headers: noStoreHeaders });

  const existing = lic.license_activations.find((a) => a.domain === domain);

  if (action === "deactivate") {
    if (existing && !existing.deactivated_at) await db.from("license_activations").update({ deactivated_at: new Date().toISOString() }).eq("id", existing.id);
    return NextResponse.json({ valid: true, deactivated: true }, { headers: noStoreHeaders });
  }

  const decision = decideActivation({ status: lic.status, expires_at: lic.expires_at, max_activations: lic.max_activations, activations: lic.license_activations }, domain);
  if (!decision.ok) return NextResponse.json({ valid: false, error: decision.reason }, { status: 403, headers: noStoreHeaders });

  if (action === "check") {
    return NextResponse.json({ valid: true, activated: decision.already, product: lic.products?.slug, expires_at: lic.expires_at }, { headers: noStoreHeaders });
  }

  if (!decision.already) {
    if (existing) await db.from("license_activations").update({ deactivated_at: null, activated_at: new Date().toISOString() }).eq("id", existing.id);
    else {
      const { error } = await db.from("license_activations").insert({ license_id: lic.id, domain });
      if (error) return NextResponse.json({ valid: false, error: "activation_failed" }, { status: 409, headers: noStoreHeaders });
    }
  }
  return NextResponse.json(
    { valid: true, activated: true, product: lic.products?.slug, activations: decision.used, max_activations: decision.max || null, expires_at: lic.expires_at },
    { headers: noStoreHeaders },
  );
}
