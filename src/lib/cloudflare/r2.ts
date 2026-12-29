import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { appUrl, getServerEnv } from "@/lib/env";
import { fileUrlSecret, filesBucket } from "@/lib/cloudflare/binding";
import { signToken } from "@/lib/security/signed-token";

/**
 * Private file storage on Cloudflare R2, in one of two modes:
 *
 * - "binding": the Worker has the bucket bound as `FILES` (wrangler.jsonc). Files are
 *   streamed through the Worker using HMAC-signed, short-lived URLs. No S3 keys needed.
 *   Product images are kept under `images/` and served by /api/assets.
 * - "s3": S3-compatible API keys (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY). Downloads and
 *   uploads use R2 presigned URLs directly. Required for uploads larger than ~100 MB.
 *
 * The binding is preferred when present.
 */
export class StorageNotConfiguredError extends Error {
  constructor() {
    super("File storage is not configured: bind an R2 bucket as FILES (and set FILE_URL_SECRET) or set R2 S3 credentials.");
  }
}

export type StorageMode = "binding" | "s3" | null;

function s3Configured() {
  const e = process.env;
  return Boolean(e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET_NAME && (e.R2_ENDPOINT || e.CLOUDFLARE_ACCOUNT_ID));
}

export function storageMode(): StorageMode {
  if (filesBucket() && fileUrlSecret()) return "binding";
  if (s3Configured()) return "s3";
  return null;
}

/** Whether product images can be uploaded (binding mode serves them itself). */
export function imageStorageAvailable() {
  const mode = storageMode();
  if (mode === "binding") return true;
  return mode === "s3" && Boolean(process.env.R2_PUBLIC_BUCKET_NAME && process.env.R2_PUBLIC_ASSETS_URL);
}

let client: S3Client | null = null;
function s3() {
  if (!s3Configured()) throw new StorageNotConfiguredError();
  if (client) return client;
  const env = getServerEnv();
  const endpoint = env.R2_ENDPOINT ?? `https://${env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

function s3Bucket(bucket: "private" | "public") {
  const env = getServerEnv();
  const name = bucket === "public" ? env.R2_PUBLIC_BUCKET_NAME : env.R2_BUCKET_NAME;
  if (!name) throw new StorageNotConfiguredError();
  return name;
}

function requireBinding() {
  const b = filesBucket();
  const secret = fileUrlSecret();
  if (!b || !secret) throw new StorageNotConfiguredError();
  return { b, secret };
}

export const DOWNLOAD_URL_TTL_SECONDS = 300;

export type DownloadClaims = { k: string; n: string };
export type UploadClaims = { k: string; t: string; s: number };

/** Short-lived download URL for a PRIVATE object. Call only after authorization. */
export async function signedDownloadUrl(key: string, fileName: string, ttlSeconds = DOWNLOAD_URL_TTL_SECONDS) {
  const ttl = Math.min(Math.max(ttlSeconds, 30), 900);
  const safeName = fileName.replace(/["\r\n]/g, "");
  if (storageMode() === "binding") {
    const { secret } = requireBinding();
    const token = await signToken<DownloadClaims>({ k: key, n: safeName }, secret, ttl);
    return `${appUrl()}/api/files/download?t=${encodeURIComponent(token)}`;
  }
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: s3Bucket("private"), Key: key, ResponseContentDisposition: `attachment; filename="${safeName}"`, ResponseCacheControl: "private, no-store" }),
    { expiresIn: ttl },
  );
}

/** One-time upload URL (10 minutes), bound to a key, content type and exact size. */
export async function signedUploadUrl(opts: {
  key: string;
  contentType: string;
  contentLength: number;
  bucket?: "private" | "public";
  endpoint?: "/api/admin/upload" | "/api/creator/upload";
}) {
  if (storageMode() === "binding") {
    const { secret } = requireBinding();
    const token = await signToken<UploadClaims>({ k: opts.key, t: opts.contentType, s: opts.contentLength }, secret, 600);
    return `${opts.endpoint ?? "/api/admin/upload"}?t=${encodeURIComponent(token)}`;
  }
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: s3Bucket(opts.bucket ?? "private"), Key: opts.key, ContentType: opts.contentType, ContentLength: opts.contentLength }), {
    expiresIn: 600,
  });
}

export async function headObject(key: string, bucket: "private" | "public" = "private") {
  if (storageMode() === "binding") {
    const obj = await requireBinding().b.head(key);
    return obj ? { size: obj.size, contentType: obj.httpMetadata?.contentType ?? null } : null;
  }
  try {
    const res = await s3().send(new HeadObjectCommand({ Bucket: s3Bucket(bucket), Key: key }));
    return { size: Number(res.ContentLength ?? 0), contentType: res.ContentType ?? null };
  } catch {
    return null;
  }
}

/** Reads the first bytes of an object for magic-byte validation. */
export async function readObjectHead(key: string, bytes = 16) {
  if (storageMode() === "binding") {
    const obj = await requireBinding().b.get(key, { range: { offset: 0, length: bytes } });
    return obj ? new Uint8Array(await obj.arrayBuffer()) : new Uint8Array();
  }
  const res = await s3().send(new GetObjectCommand({ Bucket: s3Bucket("private"), Key: key, Range: `bytes=0-${bytes - 1}` }));
  return (await res.Body?.transformToByteArray()) ?? new Uint8Array();
}

export async function deleteObject(key: string, bucket: "private" | "public" = "private") {
  if (storageMode() === "binding") return requireBinding().b.delete(key);
  await s3().send(new DeleteObjectCommand({ Bucket: s3Bucket(bucket), Key: key }));
}

export function publicAssetUrl(key: string) {
  if (storageMode() === "binding") return `${appUrl()}/api/assets/${key.split("/").map(encodeURIComponent).join("/")}`;
  const base = process.env.R2_PUBLIC_ASSETS_URL;
  if (!base) throw new StorageNotConfiguredError();
  return `${base.replace(/\/$/, "")}/${key}`;
}
