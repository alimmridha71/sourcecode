import { getSettings, SETTINGS_KEYS, type SiteSettings } from "@/lib/data/settings";
import { integrationStatus } from "@/lib/env";
import { imageStorageAvailable, storageMode } from "@/lib/cloudflare/r2";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, Card, PageHeader } from "@/components/ui/misc";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { saveSettingsAction } from "@/actions/admin/content";

export const dynamic = "force-dynamic";

const titles: Record<keyof SiteSettings, { title: string; help?: string }> = {
  brand: { title: "Brand", help: "Store name, tagline, logo URL and colours." },
  contact: { title: "Contact", help: "Shown in the footer and WhatsApp button (whatsapp = number with country code)." },
  social: { title: "Social links" },
  currency: { title: "Currency", help: "Catalogue prices are in BDT. usd_rate = BDT per 1 USD for display and Stripe charges." },
  tax: { title: "Tax", help: "When enabled and not inclusive, tax is added at checkout." },
  checkout: { title: "Checkout" },
  payments: { title: "Payment methods", help: "Toggle gateways on/off. A gateway also needs its credentials (environment secrets)." },
  seo: { title: "SEO" },
  maintenance: { title: "Maintenance mode", help: "When enabled, only admins can browse the storefront." },
  footer: { title: "Footer" },
  security: { title: "Security", help: "Signed download link lifetime (30–900 s) and downloads per user per hour." },
  membership: { title: "Membership" },
  offer_bar: {
    title: "Top offer bar with countdown",
    help: "Shows above the header on every page. ends_at = real end date/time, e.g. 2026-12-31T23:59 (Bangladesh time). The bar hides itself after that. Leave ends_at empty for no countdown.",
  },
  promo_popup: {
    title: "Coupon popup",
    help: "Shown once per visitor (again after N days). coupon_code must exist in Admin → Coupons. delay_seconds = wait before showing.",
  },
  assistant: {
    title: "AI chat assistant",
    help: "Chat bubble on every page. Without ANTHROPIC_API_KEY it answers from your products, plans and FAQs; with the key it uses Claude for natural conversations.",
  },
  recovery: {
    title: "Incomplete orders tracker",
    help: "Saves the name, phone and email a buyer types at checkout so you can follow up if they don't pay (Admin → Incomplete orders). Template placeholders: {name} {product} {total} {link} {site}. webhook_url (optional, https) = an n8n / Make / Zapier webhook that receives each lead after webhook_delay_minutes of no activity.",
  },
  manual_payment: {
    title: "Manual bKash / Nagad payment (Send Money + TrxID)",
    help: "Customers send money to your number and enter the Transaction ID. You check your bKash/Nagad app, then confirm the order in Admin → Orders. Numbers must look like 01XXXXXXXXX. account_type: personal (Send Money) or merchant (Payment).",
  },
  creator: {
    title: "Creator Marketplace & Commissions",
    help: "platform_fee_percent = % taken by platform on creator sales & support tips (e.g. 10 means creator keeps 90%). min_payout_bdt = minimum withdrawal in BDT.",
  },
  tracking: {
    title: "Facebook Pixel, Google Tag Manager & Google Analytics",
    help: "Enable tracking and enter your IDs: facebook_pixel_id (digits e.g. 123456789012345), gtm_id (e.g. GTM-XXXXXXX), ga_measurement_id (e.g. G-XXXXXXXXXX).",
  },
  call_center: {
    title: "Call Center & Helpline",
    help: "Configure the floating Call Center widget: helpline phone (e.g. +880 1833322452), WhatsApp number (with country code, e.g. 8801833322452), and support hours.",
  },
};

export default async function AdminSettings() {
  const settings = await getSettings();
  const integ = { ...integrationStatus(), r2: storageMode() !== null, r2PublicAssets: imageStorageAvailable() };
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Secrets (API keys, passwords) are never stored here — they are environment variables / Cloudflare secrets." />
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Integrations</h2>
        <ul className="flex flex-wrap gap-2">
          {Object.entries(integ).map(([k, v]) => (
            <li key={k}>
              <Badge tone={v ? "success" : "danger"}>
                {k}: {v ? "configured" : "missing credentials"}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        {SETTINGS_KEYS.map((key) => {
          const value = settings[key] as Record<string, unknown>;
          return (
            <Card key={key} className="p-5">
              <h2 className="font-semibold">{titles[key].title}</h2>
              {titles[key].help ? <p className="mb-3 mt-1 text-xs text-muted">{titles[key].help}</p> : <div className="mb-3" />}
              <AdminForm action={saveSettingsAction}>
                <input type="hidden" name="key" value={key} />
                <div className="grid gap-3 sm:grid-cols-2">
                  {Object.entries(value).map(([field, v]) =>
                    typeof v === "boolean" ? (
                      <Checkbox key={field} name={`f_${field}`} label={field.replace(/_/g, " ")} defaultChecked={v} className="sm:col-span-2" />
                    ) : (
                      <Field key={field} label={field.replace(/_/g, " ")} name={`f_${field}`}>
                        <Input id={`${key}-${field}`} name={`f_${field}`} type={typeof v === "number" ? "number" : "text"} step={typeof v === "number" ? "any" : undefined} defaultValue={v == null ? "" : String(v)} />
                      </Field>
                    ),
                  )}
                </div>
              </AdminForm>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
