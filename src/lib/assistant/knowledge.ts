import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { getFaqs, getPlans } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { availableProviders } from "@/lib/payments/registry";
import { manualMethods } from "@/lib/payments/manual";
import type { Knowledge } from "@/lib/assistant/local";

/** Loads the public facts the assistant may use. Nothing private (orders, users) is included. */
export async function loadKnowledge(): Promise<Knowledge> {
  const [settings, faqs, plans, { data: rows }] = await Promise.all([
    getSettings(),
    getFaqs(),
    getPlans(),
    createPublicClient()
      .from("products")
      .select("slug, title, short_description, effective_price, regular_price, tech_stack, membership_eligible, categories(name, slug)")
      .eq("status", "published")
      .order("sales_count", { ascending: false })
      .limit(300),
  ]);
  const payments = [
    ...availableProviders(settings.payments).map((p) => p.label),
    ...manualMethods(settings.manual_payment).map((m) => m.label),
  ];
  return {
    brand: settings.brand.name,
    products: (rows ?? []).map((r) => ({
      slug: r.slug,
      title: r.title,
      category: r.categories?.name ?? null,
      categorySlug: r.categories?.slug ?? null,
      price: Number(r.effective_price ?? r.regular_price),
      regular: Number(r.regular_price),
      tech: r.tech_stack,
      short: (r.short_description ?? "").slice(0, 160),
      membership: r.membership_eligible,
    })),
    faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })),
    plans: plans.map((p) => ({ name: p.name, slug: p.slug, price: Number(p.sale_price ?? p.price), interval: p.interval })),
    payments,
    whatsapp: settings.contact.whatsapp?.replace(/[^0-9]/g, "") || null,
    email: settings.contact.email || null,
  };
}
