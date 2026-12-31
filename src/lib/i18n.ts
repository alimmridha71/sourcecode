import "server-only";
import { cookies } from "next/headers";
import type { Currency } from "@/lib/utils";

export type Locale = "en" | "bn";

const dict = {
  en: {
    home: "Home",
    products: "Products",
    categories: "Categories",
    membership: "Membership",
    allCategories: "All categories",
    search: "Search source code, themes, plugins…",
    login: "Log in",
    register: "Sign up",
    account: "My account",
    admin: "Admin",
    cart: "Cart",
    addToCart: "Add to cart",
    buyNow: "Buy now",
    viewDetails: "View details",
    livePreview: "Live preview",
    sales: "sales",
    reviews: "reviews",
    newsletter: "Newsletter",
    subscribe: "Subscribe",
    support: "Support",
    company: "Company",
    legal: "Legal",
    language: "Language",
    currency: "Currency",
    about: "About",
    contact: "Contact",
    reviewsTutorials: "Reviews & tutorials",
    terms: "Terms & Conditions",
    privacy: "Privacy Policy",
    refundPolicy: "Refund Policy",
    downloadPolicy: "Download Policy",
  },
  bn: {
    home: "হোম",
    products: "পণ্য",
    categories: "ক্যাটাগরি",
    membership: "মেম্বারশিপ",
    allCategories: "সব ক্যাটাগরি",
    search: "সোর্স কোড, থিম, প্লাগইন খুঁজুন…",
    login: "লগ ইন",
    register: "সাইন আপ",
    account: "আমার অ্যাকাউন্ট",
    admin: "অ্যাডমিন",
    cart: "কার্ট",
    addToCart: "কার্টে যোগ করুন",
    buyNow: "এখনই কিনুন",
    viewDetails: "বিস্তারিত দেখুন",
    livePreview: "লাইভ প্রিভিউ",
    sales: "বিক্রি",
    reviews: "রিভিউ",
    newsletter: "নিউজলেটার",
    subscribe: "সাবস্ক্রাইব",
    support: "সাপোর্ট",
    company: "কোম্পানি",
    legal: "আইনি",
    language: "ভাষা",
    currency: "মুদ্রা",
    about: "আমাদের সম্পর্কে",
    contact: "যোগাযোগ",
    reviewsTutorials: "রিভিউ ও টিউটোরিয়াল",
    terms: "শর্তাবলি",
    privacy: "গোপনীয়তা নীতি",
    refundPolicy: "রিফান্ড নীতি",
    downloadPolicy: "ডাউনলোড নীতি",
  },
} as const;

export type DictKey = keyof (typeof dict)["en"];

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get("lang")?.value;
  return v === "bn" ? "bn" : "en";
}

export async function getDictionary() {
  return dict[await getLocale()];
}

export async function getDisplayCurrency(): Promise<Currency> {
  return (await cookies()).get("currency")?.value === "USD" ? "USD" : "BDT";
}
