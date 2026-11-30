import { NextResponse, type NextRequest } from "next/server";
import { fileUrlSecret, filesBucket } from "@/lib/cloudflare/binding";
import { verifyToken } from "@/lib/security/signed-token";
import { isPrivateFileKey } from "@/lib/cloudflare/asset-policy";
import { noStoreHeaders } from "@/lib/security/request";
import type { DownloadClaims } from "@/lib/cloudflare/r2";

/**
 * Serves a private file from the R2 binding. The URL is only ever produced by
 * /api/downloads after entitlement checks, and expires after a few minutes.
 */
export async function GET(req: NextRequest) {
  const bucket = filesBucket();
  const secret = fileUrlSecret();
  if (!bucket || !secret) return NextResponse.json({ error: "storage not configured" }, { status: 503, headers: noStoreHeaders });

  const claims = await verifyToken<DownloadClaims>(req.nextUrl.searchParams.get("t") ?? "", secret);
  if (!claims || typeof claims.k !== "string" || !isPrivateFileKey(claims.k)) {
    return NextResponse.json({ error: "This download link is invalid or has expired. Start the download again from your account." }, { status: 403, headers: noStoreHeaders });
  }
  const obj = await bucket.get(claims.k);
  if (!obj) return NextResponse.json({ error: "file not found" }, { status: 404, headers: noStoreHeaders });

  const name = claims.n.replace(/[^\w.\- ()]/g, "_");
  return new NextResponse(obj.body, {
    headers: {
      ...noStoreHeaders,
      "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream",
      "Content-Length": String(obj.size),
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(claims.n)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
