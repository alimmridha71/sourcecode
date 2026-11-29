"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveProductAction } from "@/actions/admin/products";
import type { Tables } from "@/types/database";

type P = Partial<Tables<"products">> & { tags?: string[] };

export function ProductForm({ product, categories }: { product: P | null; categories: { id: string; name: string; parent_id: string | null }[] }) {
  const p = product ?? {};
  const faq = (Array.isArray(p.faq) ? p.faq : []) as { q: string; a: string }[];
  return (
    <ActionForm action={saveProductAction} className="space-y-6">
      {(s) => {
        const e = s?.fieldErrors ?? {};
        return (
          <>
            {p.id ? <input type="hidden" name="id" value={p.id} /> : null}
            <section className="rounded-xl border border-line bg-white p-5">
              <h2 className="mb-4 font-semibold">Basics</h2>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Title" name="title" error={e.title} className="md:col-span-2">
                  <Input id="title" name="title" required defaultValue={p.title ?? ""} />
                </Field>
                <Field label="Slug" name="slug" hint="Leave empty to generate from the title" error={e.slug}>
                  <Input id="slug" name="slug" defaultValue={p.slug ?? ""} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
                </Field>
                <Field label="Category" name="category_id" error={e.category_id}>
                  <Select id="category_id" name="category_id" defaultValue={p.category_id ?? ""}>
                    <option value="">— None —</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parent_id ? "— " : ""}
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Product type" name="product_type" hint="e.g. source-code, wordpress-theme, saas-template" error={e.product_type}>
                  <Input id="product_type" name="product_type" required defaultValue={p.product_type ?? "source-code"} />
                </Field>
                <Field label="Status" name="status">
                  <Select id="status" name="status" defaultValue={p.status ?? "draft"}>
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </Select>
                </Field>
                <Field label="Short description" name="short_description" error={e.short_description} className="md:col-span-2">
                  <Textarea id="short_description" name="short_description" rows={2} maxLength={400} defaultValue={p.short_description ?? ""} />
                </Field>
                <Field label="Full description" name="description" hint="Plain text. Blank line = new paragraph, lines starting with “- ” = list." error={e.description} className="md:col-span-2">
                  <Textarea id="description" name="description" rows={8} defaultValue={p.description ?? ""} />
                </Field>
                <Field label="Tags" name="tags" hint="Comma or newline separated">
                  <Input id="tags" name="tags" defaultValue={(p.tags ?? []).join(", ")} />
                </Field>
                <Field label="Technology stack" name="tech_stack" hint="Comma separated, e.g. Laravel, MySQL">
                  <Input id="tech_stack" name="tech_stack" defaultValue={(p.tech_stack ?? []).join(", ")} />
                </Field>
                <Field label="Framework & version info" name="framework_info">
                  <Input id="framework_info" name="framework_info" defaultValue={p.framework_info ?? ""} />
                </Field>
                <Field label="Current version" name="current_version" error={e.current_version}>
                  <Input id="current_version" name="current_version" required defaultValue={p.current_version ?? "1.0.0"} />
                </Field>
              </div>
              <div className="mt-4 flex flex-wrap gap-5">
                <Checkbox name="is_featured" label="Featured" defaultChecked={p.is_featured} />
                <Checkbox name="is_trending" label="Trending" defaultChecked={p.is_trending} />
                <Checkbox name="is_demo" label="DEMO listing" defaultChecked={p.is_demo} />
                <Checkbox name="membership_eligible" label="Membership eligible" defaultChecked={p.membership_eligible} />
              </div>
            </section>

            <section className="rounded-xl border border-line bg-white p-5">
              <h2 className="mb-4 font-semibold">Pricing, license &amp; downloads</h2>
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Regular price (৳)" name="regular_price" error={e.regular_price}>
                  <Input id="regular_price" name="regular_price" type="number" min={0} step="0.01" required defaultValue={p.id ? p.regular_price ?? "" : 2000} />
                </Field>
                <Field label="Sale price (৳)" name="sale_price" hint="Leave empty for no discount" error={e.sale_price}>
                  <Input id="sale_price" name="sale_price" type="number" min={0} step="0.01" defaultValue={p.id ? p.sale_price ?? "" : 1800} />
                </Field>
                <Field label="Sale ends (optional)" name="sale_ends_at" hint="Shows a countdown on the product page until this time">
                  <Input id="sale_ends_at" name="sale_ends_at" type="datetime-local" defaultValue={p.sale_ends_at ? new Date(new Date(p.sale_ends_at).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : ""} />
                </Field>
                <Field label="Default license" name="default_license">
                  <Select id="default_license" name="default_license" defaultValue={p.default_license ?? "regular"}>
                    <option value="regular">Regular</option>
                    <option value="extended">Extended</option>
                    <option value="developer">Developer</option>
                  </Select>
                </Field>
                <Field label="Domain activations per license" name="max_activations" hint="0 = unlimited">
                  <Input id="max_activations" name="max_activations" type="number" min={0} defaultValue={p.max_activations ?? 1} />
                </Field>
                <Field label="Support (months)" name="support_duration_months">
                  <Input id="support_duration_months" name="support_duration_months" type="number" min={0} defaultValue={p.support_duration_months ?? 6} />
                </Field>
                <Field label="Download limit per purchase" name="download_limit" hint="Empty = unlimited">
                  <Input id="download_limit" name="download_limit" type="number" min={1} defaultValue={p.download_limit ?? ""} />
                </Field>
                <Field label="Download access (days)" name="download_expiry_days" hint="Empty = forever">
                  <Input id="download_expiry_days" name="download_expiry_days" type="number" min={1} defaultValue={p.download_expiry_days ?? ""} />
                </Field>
                <Field label="License & support terms" name="license_info" className="md:col-span-3">
                  <Textarea id="license_info" name="license_info" rows={3} defaultValue={p.license_info ?? ""} />
                </Field>
              </div>
            </section>

            <section className="rounded-xl border border-line bg-white p-5">
              <h2 className="mb-4 font-semibold">Details</h2>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Features" name="features" hint="One per line">
                  <Textarea id="features" name="features" rows={5} defaultValue={(p.features ?? []).join("\n")} />
                </Field>
                <Field label="Included files" name="included_files" hint="One per line">
                  <Textarea id="included_files" name="included_files" rows={5} defaultValue={(p.included_files ?? []).join("\n")} />
                </Field>
                <Field label="Requirements" name="requirements">
                  <Textarea id="requirements" name="requirements" rows={4} defaultValue={p.requirements ?? ""} />
                </Field>
                <Field label="Installation guide" name="installation_guide">
                  <Textarea id="installation_guide" name="installation_guide" rows={4} defaultValue={p.installation_guide ?? ""} />
                </Field>
                <Field label="Documentation" name="documentation" className="md:col-span-2">
                  <Textarea id="documentation" name="documentation" rows={4} defaultValue={p.documentation ?? ""} />
                </Field>
                <Field label="Live demo URL" name="demo_url" error={e.demo_url}>
                  <Input id="demo_url" name="demo_url" type="url" defaultValue={p.demo_url ?? ""} />
                </Field>
                <Field label="Video tutorial URL" name="video_url" error={e.video_url}>
                  <Input id="video_url" name="video_url" type="url" defaultValue={p.video_url ?? ""} />
                </Field>
                <Field label="Thumbnail URL" name="thumbnail_url" hint="Or upload below after saving" error={e.thumbnail_url} className="md:col-span-2">
                  <Input id="thumbnail_url" name="thumbnail_url" defaultValue={p.thumbnail_url ?? ""} />
                </Field>
                <Field label="Product FAQ" name="faq" hint="One per line: Question | Answer" className="md:col-span-2">
                  <Textarea id="faq" name="faq" rows={4} defaultValue={faq.map((f) => `${f.q} | ${f.a}`).join("\n")} />
                </Field>
              </div>
            </section>

            <section className="rounded-xl border border-line bg-white p-5">
              <h2 className="mb-4 font-semibold">SEO</h2>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="SEO title" name="seo_title">
                  <Input id="seo_title" name="seo_title" maxLength={200} defaultValue={p.seo_title ?? ""} />
                </Field>
                <Field label="SEO description" name="seo_description">
                  <Input id="seo_description" name="seo_description" maxLength={400} defaultValue={p.seo_description ?? ""} />
                </Field>
              </div>
            </section>
            <SubmitButton size="lg">{p.id ? "Save product" : "Create product"}</SubmitButton>
          </>
        );
      }}
    </ActionForm>
  );
}
