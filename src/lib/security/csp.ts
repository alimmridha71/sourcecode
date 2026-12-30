/**
 * Content Security Policy (enforced, nonce-based).
 *
 * External resources actually used by the app (audited 2026-11-30):
 *  - YouTube embeds (youtube-nocookie.com / youtube.com) in product pages and /reviews → frame-src
 *  - YouTube thumbnails (i.ytimg.com) and admin-entered product/logo image URLs (any https host) → img-src https:
 *  - No third-party scripts, no browser-side Supabase client (all Supabase calls are server-side) → connect-src 'self'
 *  - Fonts are self-hosted by next/font → font-src 'self'
 *  - Payment pages are full-page redirects (Stripe Checkout, SSLCommerz, bKash) and Supabase Auth / Google
 *    OAuth redirects. Browsers apply form-action to redirects that follow a form POST, so those hosts are allowed there.
 *  - wa.me / mailto / tel links are plain navigation (not restricted by CSP).
 *
 * Scripts: a fresh nonce per request + 'strict-dynamic'; no 'unsafe-inline', no 'unsafe-eval' (dev only).
 * This works because every HTML page is rendered per request (the only static routes are robots.txt and
 * sitemap.xml). Next.js reads the nonce from the CSP header and puts it on its own <script> tags.
 *
 * IMPORTANT (Next.js 16 proxy behaviour, see node_modules/next/dist/server/lib/router-utils/resolve-routes.js):
 * headers the proxy sets on its RESPONSE are copied back onto the REQUEST that Next.js renders. The
 * response CSP must therefore carry the same nonce, otherwise it overwrites the request header and
 * Next.js renders without a nonce.
 *
 * Styles keep 'unsafe-inline': React style={{…}} attributes cannot carry a nonce.
 */

export type CspOptions = { nonce: string; dev?: boolean; supabaseUrl?: string | null; reportUri?: string; tracking?: boolean };

const PAYMENT_HOSTS = ["https://checkout.stripe.com", "https://*.sslcommerz.com", "https://*.bka.sh", "https://*.pay.bka.sh"];
const AUTH_HOSTS = ["https://accounts.google.com"];
const FRAME_HOSTS = ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://www.googletagmanager.com"];
const TRACKING_CONNECT_HOSTS = [
  "https://www.googletagmanager.com",
  "https://www.google-analytics.com",
  "https://analytics.google.com",
  "https://region1.google-analytics.com",
  "https://connect.facebook.net",
  "https://www.facebook.com",
];

function origin(url: string | null | undefined) {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}

function serialize(directives: Record<string, string[]>) {
  return Object.entries(directives)
    .map(([k, v]) => (v.length ? `${k} ${v.join(" ")}` : k))
    .join("; ");
}

export function buildCsp(opts: CspOptions) {
  const supabase = origin(opts.supabaseUrl);
  return serialize({
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${opts.nonce}'`, "'strict-dynamic'", ...(opts.dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...(opts.tracking ? TRACKING_CONNECT_HOSTS : []), ...(opts.dev ? ["ws:", "wss:"] : [])],
    "frame-src": FRAME_HOSTS,
    "media-src": ["'self'", "https:"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...PAYMENT_HOSTS, ...AUTH_HOSTS, ...(supabase ? [supabase] : [])],
    "frame-ancestors": ["'self'"],
    ...(opts.dev ? {} : { "upgrade-insecure-requests": [] }),
    ...(opts.reportUri ? { "report-uri": [opts.reportUri] } : {}),
  });
}

export function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
