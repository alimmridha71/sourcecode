import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import type { Tables } from "@/types/database";

export function PlanFields({ plan, products }: { plan?: Tables<"membership_plans"> & { membership_products?: { product_id: string }[] }; products: { id: string; title: string; membership_eligible: boolean }[] }) {
  const included = new Set(plan?.membership_products?.map((m) => m.product_id) ?? []);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {plan ? <input type="hidden" name="id" value={plan.id} /> : null}
      <Field label="Name" name="name">
        <Input id="name" name="name" required defaultValue={plan?.name} />
      </Field>
      <Field label="Slug" name="slug">
        <Input id="slug" name="slug" required defaultValue={plan?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
      </Field>
      <Field label="Interval" name="interval">
        <Select id="interval" name="interval" defaultValue={plan?.interval ?? "monthly"}>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
          <option value="lifetime">Lifetime</option>
        </Select>
      </Field>
      <Field label="Duration (days)" name="duration_days" hint="Ignored for lifetime">
        <Input id="duration_days" name="duration_days" type="number" min={1} defaultValue={plan?.duration_days ?? ""} />
      </Field>
      <Field label="Price (৳)" name="price">
        <Input id="price" name="price" type="number" min={0} step="0.01" required defaultValue={plan?.price} />
      </Field>
      <Field label="Sale price (৳)" name="sale_price">
        <Input id="sale_price" name="sale_price" type="number" min={0} step="0.01" defaultValue={plan?.sale_price ?? ""} />
      </Field>
      <Field label="Store discount %" name="store_discount_percent" hint="Discount on non-included products">
        <Input id="store_discount_percent" name="store_discount_percent" type="number" min={0} max={90} defaultValue={plan?.store_discount_percent ?? 0} />
      </Field>
      <Field label="Downloads per 24h" name="daily_download_limit" hint="Empty = unlimited">
        <Input id="daily_download_limit" name="daily_download_limit" type="number" min={1} defaultValue={plan?.daily_download_limit ?? ""} />
      </Field>
      <Field label="Total download cap" name="total_download_limit" hint="Empty = none">
        <Input id="total_download_limit" name="total_download_limit" type="number" min={1} defaultValue={plan?.total_download_limit ?? ""} />
      </Field>
      <Field label="Sort order" name="sort_order">
        <Input id="sort_order" name="sort_order" type="number" min={0} defaultValue={plan?.sort_order ?? 0} />
      </Field>
      <Field label="Description" name="description" className="md:col-span-2">
        <Input id="description" name="description" defaultValue={plan?.description} />
      </Field>
      <Field label="Benefits" name="benefits" hint="One per line" className="md:col-span-3">
        <Textarea id="benefits" name="benefits" rows={4} defaultValue={(plan?.benefits ?? []).join("\n")} />
      </Field>
      <div className="flex flex-wrap gap-5 md:col-span-3">
        <Checkbox name="all_eligible_products" label="Includes ALL membership-eligible products" defaultChecked={plan?.all_eligible_products} />
        <Checkbox name="renewal_enabled" label="Renewal enabled" defaultChecked={plan ? plan.renewal_enabled : true} />
        <Checkbox name="is_active" label="Active" defaultChecked={plan ? plan.is_active : true} />
        <Checkbox name="is_popular" label="Highlight as popular" defaultChecked={plan?.is_popular} />
      </div>
      <fieldset className="md:col-span-3">
        <legend className="mb-2 text-sm font-medium">Specifically included products (used when “all eligible” is off)</legend>
        <div className="grid max-h-60 gap-1 overflow-y-auto rounded-lg border border-line p-3 sm:grid-cols-2">
          {products.map((p) => (
            <Checkbox key={p.id} name="included_product_ids" value={p.id} defaultChecked={included.has(p.id)} label={`${p.title}${p.membership_eligible ? "" : " (not eligible)"}`} />
          ))}
        </div>
      </fieldset>
    </div>
  );
}
