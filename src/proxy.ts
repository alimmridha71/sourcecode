import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { buildCsp, makeNonce } from "@/lib/security/csp";

const BLOCKED_INTERNAL_HEADERS = ["x-middleware-subrequest", "x-middleware-invoke", "x-invoke-path"] as const;

export async function proxy(request: NextRequest) {
  // Belt-and-braces defense against Next.js middleware-bypass headers (CVE-2025-29927).
  if (BLOCKED_INTERNAL_HEADERS.some((h) => request.headers.has(h))) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const nonce = makeNonce();
  const csp = buildCsp({
    nonce,
    dev: process.env.NODE_ENV !== "production",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    tracking: true,
    // Optional violation reporting to Workers logs.
    reportUri: process.env.CSP_REPORTS === "1" ? "/api/csp-report" : undefined,
  });

  // Next.js reads the nonce from the request's CSP header and adds it to its own scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("content-security-policy", csp);
  requestHeaders.set("x-nonce", nonce);

  const response = await updateSession(request, requestHeaders);
  // Same value on the response: Next.js 16 copies proxy response headers onto the rendered request,
  // so a different value here would remove the nonce (see src/lib/security/csp.ts).
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|demo/|api/payments/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
