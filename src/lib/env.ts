import { z } from "zod";

/** Public (browser-safe) configuration. Only NEXT_PUBLIC_* values belong here. */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

const optional = z.string().trim().min(1).optional();

/** Server-only secrets. Never import getServerEnv from a Client Component. */
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  CLOUDFLARE_ACCOUNT_ID: optional,
  R2_ACCESS_KEY_ID: optional,
  R2_SECRET_ACCESS_KEY: optional,
  R2_BUCKET_NAME: optional,
  R2_PUBLIC_BUCKET_NAME: optional,
  R2_ENDPOINT: z.url().optional(),
  R2_PUBLIC_ASSETS_URL: z.url().optional(),
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  RESEND_WEBHOOK_SECRET: optional,
  ADMIN_NOTIFICATION_EMAIL: optional,
  SSLCOMMERZ_STORE_ID: optional,
  SSLCOMMERZ_STORE_PASSWORD: optional,
  SSLCOMMERZ_SANDBOX: z.enum(["true", "false"]).default("true"),
  BKASH_APP_KEY: optional,
  BKASH_APP_SECRET: optional,
  BKASH_USERNAME: optional,
  BKASH_PASSWORD: optional,
  BKASH_SANDBOX: z.enum(["true", "false"]).default("true"),
  NAGAD_MERCHANT_ID: optional,
  NAGAD_MERCHANT_NUMBER: optional,
  NAGAD_PRIVATE_KEY: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  CRON_SECRET: optional,
  FILE_URL_SECRET: optional,
  ANTHROPIC_API_KEY: optional,
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

function clean(raw: Record<string, string | undefined>) {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(raw)) out[k] = v === "" ? undefined : v;
  return out;
}

export function getPublicEnv(): PublicEnv | null {
  const parsed = publicSchema.safeParse(
    clean({
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    }),
  );
  return parsed.success ? parsed.data : null;
}

export function isSupabaseConfigured() {
  return getPublicEnv() !== null && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Search-engine indexing. Off when NEXT_PUBLIC_ALLOW_INDEXING=false (staging, previews). Build-time value. */
export function allowIndexing() {
  return process.env.NEXT_PUBLIC_ALLOW_INDEXING !== "false";
}

export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(clean(process.env as Record<string, string | undefined>));
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment configuration: ${fields}`);
  }
  return parsed.data;
}

/** Which integrations have credentials, without revealing any values. */
export function integrationStatus() {
  const e = clean(process.env as Record<string, string | undefined>);
  return {
    supabase: Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY && e.SUPABASE_SERVICE_ROLE_KEY),
    r2: Boolean(e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET_NAME && (e.R2_ENDPOINT || e.CLOUDFLARE_ACCOUNT_ID)),
    r2PublicAssets: Boolean(e.R2_PUBLIC_BUCKET_NAME && e.R2_PUBLIC_ASSETS_URL),
    email: Boolean(e.RESEND_API_KEY && e.EMAIL_FROM),
    sslcommerz: Boolean(e.SSLCOMMERZ_STORE_ID && e.SSLCOMMERZ_STORE_PASSWORD),
    bkash: Boolean(e.BKASH_APP_KEY && e.BKASH_APP_SECRET && e.BKASH_USERNAME && e.BKASH_PASSWORD),
    nagad: false,
    ai: Boolean(e.ANTHROPIC_API_KEY),
    stripe: Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET),
  };
}
