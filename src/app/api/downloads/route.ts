import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";
import { resolveDownloadAccess, pickProductFile } from "@/lib/downloads";
import { accessDeniedMessages } from "@/lib/entitlements";
import { signedDownloadUrl, StorageNotConfiguredError } from "@/lib/cloudflare/r2";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/security/rate-limit";
import { isSameOrigin, noStoreHeaders } from "@/lib/security/request";
import { getSettings } from "@/lib/data/settings";
import { appUrl } from "@/lib/env";

const schema = z.object({ productId: z.uuid(), versionId: z.uuid().optional().or(z.literal("")) });

function back(req: NextRequest, error: string, returnTo = "/account/downloads") {
  const url = new URL(returnTo, req.url);
  url.searchParams.set("error", error);
  return NextResponse.redirect(url, { status: 303, headers: noStoreHeaders });
}

/**
 * Secure download: authenticate → verify entitlement or membership (server-side) →
 * rate limit → atomically record the download → redirect to a short-lived signed URL.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders });
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/account/downloads", req.url), { status: 303, headers: noStoreHeaders });

  const form = await req.formData().catch(() => null);
  const parsed = schema.safeParse({ productId: form?.get("productId"), versionId: form?.get("versionId") ?? undefined });
  if (!parsed.success) return back(req, "Invalid download request.");
  const { productId } = parsed.data;
  const versionId = parsed.data.versionId || null;

  const settings = await getSettings();
  const allowed = await rateLimit("download", user.id, { limit: settings.security.downloads_per_hour, windowSeconds: 3600 });
  if (!allowed) return back(req, "Too many downloads. Please try again later.");

  const adminDownload = isAdminRole(user.role) && form?.get("asAdmin") === "1";
  let access: { type: "purchase" | "admin_grant" | "membership" | "admin"; entitlementId: string | null; membershipId: string | null };
  if (adminDownload) {
    access = { type: "admin", entitlementId: null, membershipId: null };
  } else {
    const { decision } = await resolveDownloadAccess(user.id, productId);
    if (!decision.allowed) return back(req, accessDeniedMessages[decision.reason]);
    access =
      decision.via === "membership"
        ? { type: "membership", entitlementId: null, membershipId: decision.membershipId }
        : { type: decision.via, entitlementId: decision.entitlementId, membershipId: null };
  }

  const file = await pickProductFile(productId, versionId);
  if (!file) return back(req, "No downloadable file is available for this product yet. Please contact support.");

  // Sign first (local computation) so a storage misconfiguration never consumes a download.
  let signedUrl: string;
  try {
    signedUrl = await signedDownloadUrl(file.storage_key, file.file_name, settings.security.download_url_ttl_seconds);
  } catch (err) {
    if (err instanceof StorageNotConfiguredError) return back(req, "File storage is not configured yet. Please contact support.");
    console.error("signed url error", err);
    return back(req, "Download link could not be generated.");
  }

  const db = createAdminClient();
  const { error } = await db.rpc("consume_download", {
    p_user: user.id,
    p_product: productId,
    p_file: file.id,
    p_entitlement: access.entitlementId as string,
    p_membership: access.membershipId as string,
    p_access: access.type,
    p_ip: req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "",
    p_ua: req.headers.get("user-agent") ?? "",
  });
  if (error) {
    const map: Record<string, string> = {
      download_not_allowed: accessDeniedMessages.download_limit_reached,
      membership_inactive: accessDeniedMessages.membership_expired,
      daily_limit_reached: accessDeniedMessages.membership_daily_limit,
      download_limit_reached: accessDeniedMessages.membership_total_limit,
    };
    const key = Object.keys(map).find((k) => error.message.includes(k));
    return back(req, key ? map[key] : "Download could not be authorised.");
  }

  return NextResponse.redirect(new URL(signedUrl, req.url), { status: 303, headers: noStoreHeaders });
}
