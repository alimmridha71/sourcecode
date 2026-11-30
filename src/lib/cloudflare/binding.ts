import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Minimal subset of the Workers R2Bucket API that SourceHub uses. */
export interface R2ObjectLike {
  key: string;
  size: number;
  httpMetadata?: { contentType?: string };
}
export interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface R2BucketLike {
  head(key: string): Promise<R2ObjectLike | null>;
  get(key: string, options?: { range?: { offset: number; length: number } }): Promise<R2ObjectBodyLike | null>;
  put(key: string, value: ReadableStream | ArrayBuffer | string, options?: { httpMetadata?: { contentType?: string } }): Promise<R2ObjectLike>;
  delete(key: string): Promise<void>;
}

/**
 * The private bucket bound to the Worker as `FILES` (see wrangler.jsonc).
 * Returns null outside the Cloudflare runtime (e.g. `next start` on a laptop).
 */
export function filesBucket(): R2BucketLike | null {
  try {
    const { env } = getCloudflareContext();
    const b = (env as unknown as Record<string, unknown>).FILES as R2BucketLike | undefined;
    return b && typeof b.get === "function" ? b : null;
  } catch {
    return null;
  }
}

/** Secret used to sign download/upload URLs when serving through the binding. */
export function fileUrlSecret() {
  return process.env.FILE_URL_SECRET || null;
}

/** Cloudflare Workers Rate Limiting binding (see wrangler.jsonc "ratelimits"). Null outside Workers. */
export interface EdgeLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
export function edgeLimiter(): EdgeLimiter | null {
  try {
    const { env } = getCloudflareContext();
    const l = (env as unknown as Record<string, unknown>).EDGE_LIMITER as EdgeLimiter | undefined;
    return l && typeof l.limit === "function" ? l : null;
  } catch {
    return null;
  }
}
