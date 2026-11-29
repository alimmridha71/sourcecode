import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, isAdminRole } from "@/lib/auth/session";
import { fileUrlSecret, filesBucket } from "@/lib/cloudflare/binding";
import { verifyToken } from "@/lib/security/signed-token";
import { isSameOrigin, noStoreHeaders } from "@/lib/security/request";
import type { UploadClaims } from "@/lib/cloudflare/r2";

/**
 * Receives an admin upload and writes it to the R2 binding. Requires BOTH an admin
 * session and a short-lived token issued by createUploadUrlAction, which fixes the
 * storage key, content type and exact size. (Workers accept request bodies up to
 * ~100 MB on the Free/Pro plans; larger archives need the S3 presigned mode.)
 */
export async function PUT(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders });
  const user = await getSessionUser();
  if (!user || !isAdminRole(user.role) || user.profile.status !== "active") return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStoreHeaders });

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
  // R2 needs a stream with a declared length. FixedLengthStream (Workers runtime) streams
  // the body through without buffering it in memory and errors if the size differs.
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
    console.error("R2 upload failed", err);
    return NextResponse.json({ error: "Storage rejected the upload. Please retry." }, { status: 502, headers: noStoreHeaders });
  }
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
