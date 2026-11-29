import "server-only";
import { headers } from "next/headers";
import { appUrl } from "@/lib/env";

export async function clientIp() {
  const h = await headers();
  return h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
}

export async function userAgent() {
  return (await headers()).get("user-agent") ?? "";
}

/**
 * CSRF protection for cookie-authenticated Route Handlers (Server Actions already
 * verify Origin). Rejects cross-site POSTs.
 */
export function isSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) {
    const site = req.headers.get("sec-fetch-site");
    return site === null || site === "same-origin" || site === "none";
  }
  try {
    const o = new URL(origin);
    const self = new URL(req.url);
    const configured = new URL(appUrl());
    return o.host === self.host || o.host === configured.host;
  } catch {
    return false;
  }
}

export const noStoreHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
};
