import { z } from "zod";
import { isDisposableEmailSync } from "@/lib/security/disposable-email";

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v) || v.startsWith("/"), "Must be an http(s) URL");

export const emailSchema = z.email("Enter a valid email").trim().toLowerCase().max(254);
export const passwordSchema = z
  .string()
  .min(8, "At least 8 characters")
  .max(72, "At most 72 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");

export const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?[0-9 -]{6,20}$/, "Enter a valid phone number");

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, "Password is required").max(72) });
export const registerSchema = z.object({
  full_name: trimmed(120).min(2, "Enter your name"),
  email: emailSchema.refine((e) => !isDisposableEmailSync(e), "Temporary or disposable emails are not allowed. Use a real email address."),
  password: passwordSchema,
});
export const forgotSchema = z.object({ email: emailSchema });
export const resetSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });

export const checkoutSchema = z.object({
  customer_name: trimmed(120).min(2, "Enter your name"),
  customer_email: emailSchema,
  customer_phone: phoneSchema,
  company: optionalText(120),
  address: optionalText(300),
  city: optionalText(80),
  country: trimmed(80).default("Bangladesh"),
  payment_method: z.enum(["sslcommerz", "bkash", "stripe", "nagad", "bkash_manual", "nagad_manual"]),
  idempotency_key: z.uuid(),
  accept_terms: z.literal("on", { message: "Please accept the terms" }),
  plan: z.string().trim().max(60).optional(),
  // Manual wallet payments only (Send Money + TrxID)
  sender_number: z.string().trim().max(20).optional(),
  trx_id: z.string().trim().max(30).optional(),
})
  .superRefine((v, ctx) => {
    if (v.payment_method !== "bkash_manual" && v.payment_method !== "nagad_manual") return;
    const digits = (v.sender_number ?? "").replace(/[^\d]/g, "").replace(/^880/, "0").replace(/^8801/, "01");
    if (!/^01[3-9]\d{8}$/.test(digits)) ctx.addIssue({ code: "custom", path: ["sender_number"], message: "Enter the 11-digit number you paid from (01XXXXXXXXX)" });
    if (!/^[A-Za-z0-9]{6,20}$/.test((v.trx_id ?? "").replace(/\s+/g, ""))) ctx.addIssue({ code: "custom", path: ["trx_id"], message: "Enter the Transaction ID (TrxID) from your payment SMS" });
  });

export const profileSchema = z.object({
  full_name: trimmed(120).min(2),
  phone: z.union([phoneSchema, z.literal("")]).transform((v) => v || null),
  preferred_language: z.enum(["en", "bn"]),
  preferred_currency: z.enum(["BDT", "USD"]),
  company: optionalText(120),
  address: optionalText(300),
  city: optionalText(80),
  country: optionalText(80),
});

export const reviewSchema = z.object({
  product_id: z.uuid(),
  rating: z.coerce.number().int().min(1).max(5),
  title: optionalText(120),
  body: trimmed(4000).min(10, "Please write at least 10 characters"),
});

export const ticketSchema = z.object({
  subject: trimmed(200).min(3),
  description: trimmed(10000).min(10),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  order_id: z.uuid().optional().or(z.literal("")).transform((v) => v || null),
});

export const ticketReplySchema = z.object({ ticket_id: z.uuid(), body: trimmed(10000).min(1) });

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes");

const lines = (max = 50) =>
  z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, max),
    );

const money = z.coerce.number().min(0).max(100_000_000);
const optionalMoney = z
  .union([z.literal(""), z.coerce.number().min(0).max(100_000_000)])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));
const optionalPositiveInt = z
  .union([z.literal(""), z.coerce.number().int().positive().max(100000)])
  .optional()
  .transform((v) => (v === "" || v === undefined ? null : v));
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("")])
  .optional()
  .transform((v) => v === "on" || v === "true");

export const productSchema = z
  .object({
    title: trimmed(200).min(3),
    slug: slugSchema,
    short_description: trimmed(400),
    description: trimmed(50000),
    category_id: z.uuid().optional().or(z.literal("")).transform((v) => v || null),
    product_type: trimmed(60).min(2),
    tech_stack: lines(20),
    framework_info: optionalText(300),
    features: lines(50),
    requirements: optionalText(5000),
    installation_guide: optionalText(20000),
    documentation: optionalText(50000),
    included_files: lines(50),
    tags: lines(20),
    demo_url: optionalUrl,
    video_url: optionalUrl,
    thumbnail_url: optionalUrl,
    regular_price: money,
    sale_price: optionalMoney,
    license_info: optionalText(5000),
    default_license: z.enum(["regular", "extended", "developer"]),
    max_activations: z.coerce.number().int().min(0).max(1000),
    support_duration_months: z.coerce.number().int().min(0).max(120),
    current_version: trimmed(30).min(1),
    status: z.enum(["draft", "published", "archived"]),
    is_featured: checkbox,
    is_trending: checkbox,
    is_demo: checkbox,
    membership_eligible: checkbox,
    download_limit: optionalPositiveInt,
    download_expiry_days: optionalPositiveInt,
    sale_ends_at: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? new Date(v.length <= 16 ? `${v}:00+06:00` : v).toISOString() : null))
      .refine((v) => v === null || !Number.isNaN(Date.parse(v)), "Invalid date"),
    seo_title: optionalText(200),
    seo_description: optionalText(400),
    faq: z
      .string()
      .optional()
      .transform((v) =>
        (v ?? "")
          .split(/\r?\n/)
          .map((l) => l.split("|").map((s) => s.trim()))
          .filter(([q, a]) => q && a)
          .slice(0, 30)
          .map(([q, a]) => ({ q, a })),
      ),
  })
  .refine((v) => v.sale_price === null || v.sale_price <= v.regular_price, { message: "Sale price must be ≤ regular price", path: ["sale_price"] });

export const categorySchema = z.object({
  name: trimmed(120).min(2),
  name_bn: optionalText(120),
  slug: slugSchema,
  description: optionalText(1000),
  icon: optionalText(40),
  parent_id: z.uuid().optional().or(z.literal("")).transform((v) => v || null),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_active: checkbox,
  is_featured: checkbox,
});

export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,40}$/, "3–40 letters, numbers, - or _"),
    description: optionalText(300),
    type: z.enum(["percentage", "fixed"]),
    value: z.coerce.number().positive().max(10_000_000),
    scope: z.enum(["all", "product", "category", "membership"]),
    product_ids: z.array(z.uuid()).default([]),
    category_ids: z.array(z.uuid()).default([]),
    min_purchase: z.coerce.number().min(0).default(0),
    max_discount: optionalMoney,
    usage_limit: optionalPositiveInt,
    usage_limit_per_user: optionalPositiveInt,
    first_order_only: checkbox,
    starts_at: optionalText(40),
    expires_at: optionalText(40),
    is_active: checkbox,
  })
  .refine((v) => v.type !== "percentage" || v.value <= 100, { message: "Percentage must be ≤ 100", path: ["value"] });

export const planSchema = z
  .object({
    name: trimmed(120).min(2),
    slug: slugSchema,
    description: trimmed(2000),
    interval: z.enum(["monthly", "yearly", "lifetime"]),
    duration_days: optionalPositiveInt,
    price: money,
    sale_price: optionalMoney,
    store_discount_percent: z.coerce.number().int().min(0).max(90),
    benefits: lines(30),
    all_eligible_products: checkbox,
    daily_download_limit: optionalPositiveInt,
    total_download_limit: optionalPositiveInt,
    renewal_enabled: checkbox,
    is_active: checkbox,
    is_popular: checkbox,
    sort_order: z.coerce.number().int().min(0).default(0),
    included_product_ids: z.array(z.uuid()).default([]),
  })
  .transform((v) => ({ ...v, duration_days: v.interval === "lifetime" ? null : v.duration_days ?? (v.interval === "monthly" ? 30 : 365) }));

export const licenseActivationSchema = z.object({
  license_key: z.string().trim().toUpperCase().regex(/^SH-[A-F0-9]{5}-[A-F0-9]{5}-[A-F0-9]{5}-[A-F0-9]{5}$/),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, ""))
    .pipe(z.string().regex(/^[a-z0-9.-]{3,253}$/, "Invalid domain")),
  action: z.enum(["activate", "deactivate", "check"]).default("activate"),
});

export const creatorOnboardingSchema = z
  .object({
    account_type: z.enum(["member", "creator"]),
    full_name: trimmed(120).min(2, "Enter your display name"),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .max(32)
      .optional()
      .transform((v) => (v ? v : null)),
    bio: optionalText(600),
    creator_category: optionalText(60),
    support_price: z.coerce.number().min(10, "Minimum support price is ৳10").max(50000).default(50),
    avatar_url: optionalUrl,
    cover_url: optionalUrl,
    website_url: optionalUrl,
    facebook_url: optionalUrl,
    youtube_url: optionalUrl,
    github_url: optionalUrl,
  })
  .superRefine((v, ctx) => {
    if (v.account_type === "creator") {
      if (!v.username || !/^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$/.test(v.username)) {
        ctx.addIssue({
          code: "custom",
          path: ["username"],
          message: "Creator username must be 3–32 chars (lowercase letters, numbers, - or _)",
        });
      }
    }
  });

export const creatorProductSchema = z
  .object({
    title: trimmed(180).min(3, "Title must be at least 3 characters"),
    slug: slugSchema,
    short_description: trimmed(300).min(10, "Short description must be at least 10 characters"),
    description: trimmed(50000).min(20, "Full description must be at least 20 characters"),
    category_id: z.uuid("Select a category"),
    product_type: trimmed(60).default("source-code"),
    tech_stack: lines(25),
    features: lines(40),
    included_files: lines(40),
    requirements: optionalText(2000),
    installation_guide: optionalText(20000),
    demo_url: optionalUrl,
    video_url: optionalUrl,
    thumbnail_url: optionalUrl,
    regular_price: money,
    sale_price: optionalMoney,
    current_version: trimmed(30).default("1.0.0"),
    submit_for_review: checkbox,
  })
  .refine((v) => v.sale_price === null || v.sale_price <= v.regular_price, {
    message: "Sale price cannot exceed regular price",
    path: ["sale_price"],
  });

export const creatorPayoutRequestSchema = z.object({
  amount: z.coerce.number().positive("Enter a valid amount").max(10_000_000),
  method: z.enum(["bkash", "nagad", "rocket", "bank"]),
  account_number: trimmed(80).min(5, "Enter your payout account number"),
  account_name: optionalText(120),
  bank_name: optionalText(120),
  branch_name: optionalText(120),
});

export const supportCheckoutSchema = z.object({
  creator_id: z.uuid(),
  units: z.coerce.number().int().min(1).max(100),
  supporter_name: trimmed(120).min(2, "Enter your name"),
  supporter_email: emailSchema,
  supporter_phone: phoneSchema,
  supporter_message: optionalText(500),
  payment_method: z.enum(["sslcommerz", "bkash", "stripe", "nagad", "bkash_manual", "nagad_manual"]),
  idempotency_key: z.uuid(),
  sender_number: z.string().trim().max(20).optional(),
  trx_id: z.string().trim().max(30).optional(),
});

export function formToObject(fd: FormData, multi: string[] = []) {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (multi.includes(k)) {
      (obj[k] ??= [] as unknown[]);
      (obj[k] as unknown[]).push(v);
    } else obj[k] = typeof v === "string" ? v : v;
  }
  for (const m of multi) obj[m] ??= [];
  return obj;
}

export type ActionState = { ok?: boolean; error?: string; message?: string; fieldErrors?: Record<string, string[] | undefined> } | null;

export function zodFieldErrors(err: z.ZodError) {
  return z.flattenError(err).fieldErrors as Record<string, string[] | undefined>;
}
