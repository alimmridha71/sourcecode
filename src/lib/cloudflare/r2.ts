import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getServerEnv, integrationStatus } from "@/lib/env";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("Cloudflare R2 is not configured. Set R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME and R2_ENDPOINT.");
  }
}

let client: S3Client | null = null;

function r2() {
  if (!integrationStatus().r2) throw new StorageNotConfiguredError();
  if (client) return client;
  const env = getServerEnv();
  const endpoint = env.R2_ENDPOINT ?? `https://${env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
    // Workers have no filesystem; avoid optional checksum headers R2 doesn't need.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

function privateBucket() {
  return getServerEnv().R2_BUCKET_NAME!;
}

export const DOWNLOAD_URL_TTL_SECONDS = 300;

/** Short-lived signed GET URL for a PRIVATE object. Call only after authorization. */
export async function signedDownloadUrl(key: string, fileName: string, ttlSeconds = DOWNLOAD_URL_TTL_SECONDS) {
  const safeName = fileName.replace(/["\r\n]/g, "");
  return getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: privateBucket(),
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safeName}"`,
      ResponseCacheControl: "private, no-store",
    }),
    { expiresIn: Math.min(Math.max(ttlSeconds, 30), 900) },
  );
}

/** Presigned PUT so large source archives go straight to R2 (not through the Worker). */
export async function signedUploadUrl(opts: { key: string; contentType: string; contentLength: number; bucket?: "private" | "public" }) {
  const env = getServerEnv();
  const Bucket = opts.bucket === "public" ? env.R2_PUBLIC_BUCKET_NAME : privateBucket();
  if (!Bucket) throw new StorageNotConfiguredError();
  return getSignedUrl(r2(), new PutObjectCommand({ Bucket, Key: opts.key, ContentType: opts.contentType, ContentLength: opts.contentLength }), {
    expiresIn: 600,
  });
}

export async function headObject(key: string, bucket: "private" | "public" = "private") {
  const env = getServerEnv();
  const Bucket = bucket === "public" ? env.R2_PUBLIC_BUCKET_NAME! : privateBucket();
  try {
    const res = await r2().send(new HeadObjectCommand({ Bucket, Key: key }));
    return { size: Number(res.ContentLength ?? 0), contentType: res.ContentType ?? null };
  } catch {
    return null;
  }
}

/** Reads the first bytes of an object for magic-byte validation. */
export async function readObjectHead(key: string, bytes = 16) {
  const res = await r2().send(new GetObjectCommand({ Bucket: privateBucket(), Key: key, Range: `bytes=0-${bytes - 1}` }));
  const arr = await res.Body?.transformToByteArray();
  return arr ?? new Uint8Array();
}

export async function deleteObject(key: string, bucket: "private" | "public" = "private") {
  const env = getServerEnv();
  const Bucket = bucket === "public" ? env.R2_PUBLIC_BUCKET_NAME! : privateBucket();
  await r2().send(new DeleteObjectCommand({ Bucket, Key: key }));
}

export function publicAssetUrl(key: string) {
  const base = getServerEnv().R2_PUBLIC_ASSETS_URL;
  if (!base) throw new StorageNotConfiguredError();
  return `${base.replace(/\/$/, "")}/${key}`;
}
