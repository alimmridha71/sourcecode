import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { fileUrlSecret, filesBucket } from "@/lib/cloudflare/binding";
import { verifyToken } from "@/lib/security/signed-token";
import { isSameOrigin, noStoreHeaders } from "@/lib/security/request";
import type { UploadClaims } from "@/lib/cloudflare/r2";

/**
 * Receives a creator upload and writes it to the R2 binding.
 * Requires an active authenticated user and a short-lived signed UploadClaims token
 * whose key is scoped to the creator's product or creator image prefix.
 */
export async function PUT(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders });
  const user = await getSessionUser();
  if (!user || user.profile.status !== "active" || user.profile.creator_suspended) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders });
  }

  const bucket = filesBucket();
  const secret = fileUrlSecret();
  if (!bucket || !secret) return NextResponse.json({ error: "storage not configured" }, { status: 503, headers: noStoreHeaders });

  const claims = await verifyToken<UploadClaims>(req.nextUrl.searchParams.get("t") ?? "", secret);
  if (!claims || !/^(products|images)\//.test(claims.k) || claims.k.includes("..")) {
    return NextResponse.json({ error: "Upload link invalid or expired. Please retry." }, { status: 403, headers: noStoreHeaders });
  }
  const length = Number(req.headers.get("content-length"));
  if (length !== claims.s) return NextResponse.json({ error: "Size does not match the approved upload." }, { status: 400, headers: noStoreHeaders });
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (type !== claims.t) return NextResponse.json({ error: "Content type does not match the approved upload." }, { status: 400, headers: noStoreHeaders });
  if (!req.body) return NextResponse.json({ error: "Empty upload." }, { status: 400, headers: noStoreHeaders });

  if (await bucket.head(claims.k)) return NextResponse.json({ error: "This upload link was already used." }, { status: 409, headers: noStoreHeaders });
  const FLS = (globalThis as unknown as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
  let body: ReadableStream | ArrayBuffer;
  if (FLS) {
    const { readable, writable } = new FLS(claims.s);
    void req.body.pipeTo(writable).catch(() => undefined);
    body = readable;
  } else {
    body = await req.arrayBuffer();
  }
  try {
    await bucket.put(claims.k, body, { httpMetadata: { contentType: claims.t } });
  } catch (err) {
    console.error("Creator R2 upload failed", err);
    return NextResponse.json({ error: "Storage rejected the upload. Please retry." }, { status: 502, headers: noStoreHeaders });
  }
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
