import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";

export type SiteSettings = {
  brand: { name: string; tagline: string; logo_url: string | null; primary_color: string; accent_color: string };
  contact: { email: string; phone: string; whatsapp: string; address: string };
  social: Record<string, string | null>;
  currency: { default: "BDT" | "USD"; usd_rate: number };
  tax: { enabled: boolean; rate_percent: number; label: string; inclusive: boolean };
  checkout: { guest_checkout_enabled: boolean };
  payments: Record<string, boolean>;
  seo: { title: string; description: string; og_image: string | null };
  maintenance: { enabled: boolean; message: string };
  footer: { about: string; copyright: string };
  security: { download_url_ttl_seconds: number; downloads_per_hour: number };
  membership: { allow_plan_change: boolean };
  offer_bar: { enabled: boolean; text: string; price_label: string; old_price_label: string; ends_at: string; button_label: string; link: string };
  promo_popup: { enabled: boolean; eyebrow: string; title: string; subtitle: string; coupon_code: string; discount_label: string; button_label: string; link: string; delay_seconds: number; show_again_after_days: number };
  assistant: { enabled: boolean; name: string; greeting: string };
  recovery: { enabled: boolean; capture_notice: string; whatsapp_template: string; webhook_url: string; webhook_delay_minutes: number };
  manual_payment: { enabled: boolean; bkash_number: string; nagad_number: string; account_type: string; verify_hours: number; instructions: string };
  creator: { enabled: boolean; platform_fee_percent: number; min_payout_bdt: number; auto_approve_products: boolean; allow_support_tips: boolean };
  tracking: { enabled: boolean; facebook_pixel_id: string; gtm_id: string; ga_measurement_id: string };
  call_center: { enabled: boolean; phone: string; whatsapp: string; hours: string };
};

export const DEFAULT_SETTINGS: SiteSettings = {
  brand: { name: "SourceKori", tagline: "Buy • Download • Grow", logo_url: null, primary_color: "#111111", accent_color: "#FFDD00" },
  contact: { email: "hello@sourcekori.com", phone: "+880 1833322452", whatsapp: "8801833322452", address: "" },
  social: {},
  currency: { default: "BDT", usd_rate: 122 },
  tax: { enabled: false, rate_percent: 0, label: "VAT", inclusive: false },
  checkout: { guest_checkout_enabled: true },
  payments: { sslcommerz: true, bkash: true, stripe: true, nagad: false },
  seo: {
    title: "SourceKori — Discover Creators, Source Code & Digital Products",
    description: "Buy and download production-ready website source code, SaaS templates, WordPress plugins, and digital products — or launch your creator page and earn commissions.",
    og_image: null,
  },
  maintenance: { enabled: false, message: "We are performing scheduled maintenance." },
  footer: { about: "Premium source code and digital products.", copyright: "All rights reserved." },
  security: { download_url_ttl_seconds: 300, downloads_per_hour: 30 },
  membership: { allow_plan_change: true },
  offer_bar: {
    enabled: false,
    text: "Lifetime Membership",
    price_label: "৳14,999",
    old_price_label: "৳19,999",
    ends_at: "",
    button_label: "Get all access",
    link: "/membership",
  },
  promo_popup: {
    enabled: false,
    eyebrow: "Welcome offer",
    title: "10% off your first order",
    subtitle: "Use this code at checkout",
    coupon_code: "",
    discount_label: "10% OFF",
    button_label: "Browse products",
    link: "/products",
    delay_seconds: 6,
    show_again_after_days: 3,
  },
  assistant: {
    enabled: true,
    name: "SourceKori Assistant",
    greeting: "Hello! What kind of website source code or digital product are you looking for?",
  },
  recovery: {
    enabled: true,
    capture_notice: "আপনার নাম ও নম্বর আমরা সংরক্ষণ করি, যাতে অর্ডার শেষ করতে সমস্যা হলে আমরা সাহায্য করতে পারি।",
    whatsapp_template: "আসসালামু আলাইকুম {name}, আপনি {site}-এ {product} ({total}) অর্ডার শুরু করেছিলেন কিন্তু শেষ করেননি। কোনো সমস্যা হলে জানাবেন, আমরা সাহায্য করবো। অর্ডার শেষ করুন: {link}",
    webhook_url: "",
    webhook_delay_minutes: 30,
  },
  manual_payment: {
    enabled: false,
    bkash_number: "",
    nagad_number: "",
    account_type: "personal",
    verify_hours: 6,
    instructions: "Use Send Money from your bKash/Nagad app, then enter the number you paid from and the Transaction ID (TrxID).",
  },
  creator: {
    enabled: true,
    platform_fee_percent: 10,
    min_payout_bdt: 500,
    auto_approve_products: false,
    allow_support_tips: true,
  },
  tracking: {
    enabled: false,
    facebook_pixel_id: "",
    gtm_id: "",
    ga_measurement_id: "",
  },
  call_center: {
    enabled: true,
    phone: "+880 1833322452",
    whatsapp: "8801833322452",
    hours: "10:00 AM – 10:00 PM (Daily)",
  },
};

/** All settings (public and private) — server use only. */
export const getSettings = cache(async (): Promise<SiteSettings> => {
  if (!isSupabaseConfigured()) return DEFAULT_SETTINGS;
  const { data, error } = await createAdminClient().from("site_settings").select("key, value");
  if (error || !data) return DEFAULT_SETTINGS;
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of data) {
    const def = (DEFAULT_SETTINGS as Record<string, unknown>)[row.key];
    merged[row.key] = def && typeof def === "object" && row.value && typeof row.value === "object" ? { ...def, ...(row.value as object) } : row.value;
  }
  return merged as SiteSettings;
});

export const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof SiteSettings)[];
export const PRIVATE_SETTINGS_KEYS: (keyof SiteSettings)[] = ["security", "recovery"];
