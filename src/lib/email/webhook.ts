/**
 * Resend delivery-event webhooks are signed the Svix way:
 *   signature = base64( HMAC-SHA256( base64decode(secret without "whsec_"), `${id}.${timestamp}.${body}` ) )
 * sent as `svix-signature: v1,<sig> [v1,<sig2> …]` with `svix-id` and `svix-timestamp`.
 * Pure Web Crypto (works on Cloudflare Workers). Exported for tests.
 */
const enc = new TextEncoder();

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signSvix(secret: string, id: string, timestamp: string, body: string) {
  const key = await crypto.subtle.importKey("raw", b64ToBytes(secret.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return bytesToB64(await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${timestamp}.${body}`)));
}

export async function verifySvix(
  secret: string | undefined,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 300) return false; // replay window: 5 minutes
  let expected: string;
  try {
    expected = await signSvix(secret, headers.id, headers.timestamp, body);
  } catch {
    return false;
  }
  return headers.signature
    .split(" ")
    .map((part) => part.split(","))
    .some(([version, sig]) => version === "v1" && typeof sig === "string" && safeEqual(sig, expected));
}

/** Maps a Resend event type to our email_logs status (null = ignore). */
export function statusForEvent(type: string): "delivered" | "bounced" | "complained" | null {
  if (type === "email.delivered") return "delivered";
  if (type === "email.bounced") return "bounced";
  if (type === "email.complained") return "complained";
  return null;
}
