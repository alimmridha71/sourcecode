import { NextResponse, type NextRequest } from "next/server";
import { filesBucket } from "@/lib/cloudflare/binding";
import { isPublicImageKey } from "@/lib/cloudflare/asset-policy";

/**
 * Public product images (thumbnails, screenshots) stored under `images/` in the
 * bucket. Only that prefix is ever served here — private source files under
 * `products/` are never reachable through this route.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const key = path.map((p) => decodeURIComponent(p)).join("/");
  if (!isPublicImageKey(key)) return new NextResponse("Not found", { status: 404 });
  const bucket = filesBucket();
  if (!bucket) return new NextResponse("Not found", { status: 404 });
  const obj = await bucket.get(key);
  if (!obj) return new NextResponse("Not found", { status: 404 });
  const type = obj.httpMetadata?.contentType || "application/octet-stream";
  if (!type.startsWith("image/")) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(obj.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
      // SVGs can contain script; force a sandbox when viewed directly.
      ...(type === "image/svg+xml" ? { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
}
