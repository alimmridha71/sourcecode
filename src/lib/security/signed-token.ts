/**
 * Compact HMAC-SHA256 signed tokens (Web Crypto: works on Workers and Node).
 * Used for short-lived download links and one-time admin upload URLs when files
 * are served through the Worker's R2 binding instead of S3 presigned URLs.
 */
import { timingSafeEqualStr } from "@/lib/security/compare";

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function signToken<T extends object>(payload: T, secret: string, ttlSeconds: number) {
  const body = b64url(enc.encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  return `${body}.${await hmac(secret, body)}`;
}

export async function verifyToken<T>(token: string, secret: string): Promise<(T & { exp: number }) | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  if (!timingSafeEqualStr(sig, await hmac(secret, body))) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64url(body))) as T & { exp: number };
    if (typeof data.exp !== "number" || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch {
    return null;
  }
}
