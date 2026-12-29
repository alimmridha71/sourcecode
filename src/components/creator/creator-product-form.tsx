"use client";

import { useActionState, useState } from "react";
import { saveCreatorProductAction } from "@/actions/creator";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { slugify } from "@/lib/utils";

type Category = { id: string; name: string };
type CreatorProductRow = {
  id: string;
  title: string;
  slug: string;
  short_description: string;
  description: string;
  category_id: string | null;
  product_type: string;
  tech_stack: string[];
  features: string[];
  included_files: string[];
  requirements: string | null;
  installation_guide: string | null;
  demo_url: string | null;
  video_url: string | null;
  thumbnail_url: string | null;
  regular_price: number;
  sale_price: number | null;
  current_version: string;
  status: string;
  rejection_reason?: string | null;
};

export function CreatorProductForm({
  product,
  categories,
  autoApprove,
  platformFeePercent,
}: {
  product?: CreatorProductRow;
  categories: Category[];
  autoApprove: boolean;
  platformFeePercent: number;
}) {
  const [state, action] = useActionState(saveCreatorProductAction, null);
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(product));

  return (
    <form action={action} className="space-y-6 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
      {product ? <input type="hidden" name="id" value={product.id} /> : null}
      {state?.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state?.ok ? <Alert tone="success">{state.message}</Alert> : null}
      {product?.status === "rejected" && product.rejection_reason ? (
        <Alert tone="error">
          <strong>Rejected by admin:</strong> {product.rejection_reason}. Fix the issue and submit again.
        </Alert>
      ) : null}

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
        <strong>Creator Commission:</strong> You keep{" "}
        <strong>{100 - platformFeePercent}%</strong> of every sale (Platform fee: {platformFeePercent}%).
        {!autoApprove ? " New submissions are reviewed by an admin before going live." : " Submissions are published immediately."}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Product Title" name="title" error={state?.fieldErrors?.title}>
          <Input
            name="title"
            defaultValue={product?.title ?? ""}
            required
            placeholder="e.g. Next.js SaaS Starter Kit"
            onChange={(e) => {
              if (!slugEdited) setSlug(slugify(e.target.value));
            }}
          />
        </Field>
        <Field label="URL Slug" name="slug" error={state?.fieldErrors?.slug}>
          <Input
            name="slug"
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
            }}
            required
            placeholder="nextjs-saas-starter-kit"
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Category" name="category_id" error={state?.fieldErrors?.category_id}>
          <Select name="category_id" defaultValue={product?.category_id ?? categories[0]?.id ?? ""} required>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Product Type" name="product_type" error={state?.fieldErrors?.product_type}>
          <Select name="product_type" defaultValue={product?.product_type ?? "source-code"}>
            <option value="source-code">Source Code / Script</option>
            <option value="template">UI Kit / Template</option>
            <option value="wordpress">WordPress Theme / Plugin</option>
            <option value="ebook">E-book / Guide</option>
            <option value="course">Video Course / Assets</option>
            <option value="mobile-app">Mobile App</option>
          </Select>
        </Field>
        <Field label="Version" name="current_version" error={state?.fieldErrors?.current_version}>
          <Input name="current_version" defaultValue={product?.current_version ?? "1.0.0"} required />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Regular Price (BDT ৳)" name="regular_price" error={state?.fieldErrors?.regular_price}>
          <Input name="regular_price" type="number" min={0} step="1" defaultValue={product?.regular_price ?? 499} required />
        </Field>
        <Field label="Sale Price (BDT ৳, optional)" name="sale_price" error={state?.fieldErrors?.sale_price}>
          <Input name="sale_price" type="number" min={0} step="1" defaultValue={product?.sale_price ?? ""} placeholder="Leave blank for no discount" />
        </Field>
      </div>

      <Field label="Short Description" name="short_description" error={state?.fieldErrors?.short_description}>
        <Input
          name="short_description"
          defaultValue={product?.short_description ?? ""}
          required
          placeholder="One-line summary shown on Discover & product cards"
        />
      </Field>

      <Field label="Full Description" name="description" error={state?.fieldErrors?.description}>
        <Textarea
          name="description"
          defaultValue={product?.description ?? ""}
          rows={6}
          required
          placeholder="Describe what buyers get, key features, and use cases..."
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tech Stack / Tags (comma or newline separated)" name="tech_stack">
          <Input name="tech_stack" defaultValue={(product?.tech_stack ?? []).join(", ")} placeholder="Next.js, Tailwind, TypeScript" />
        </Field>
        <Field label="Included Files (comma or newline separated)" name="included_files">
          <Input name="included_files" defaultValue={(product?.included_files ?? []).join(", ")} placeholder="Source ZIP, Documentation PDF" />
        </Field>
      </div>

      <Field label="Key Features (one per line)" name="features">
        <Textarea name="features" defaultValue={(product?.features ?? []).join("\n")} rows={3} placeholder="Responsive design&#10;Dark mode&#10;Clean code" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Thumbnail URL (optional)" name="thumbnail_url" error={state?.fieldErrors?.thumbnail_url}>
          <Input name="thumbnail_url" defaultValue={product?.thumbnail_url ?? ""} placeholder="https://..." />
        </Field>
        <Field label="Live Demo URL (optional)" name="demo_url" error={state?.fieldErrors?.demo_url}>
          <Input name="demo_url" defaultValue={product?.demo_url ?? ""} placeholder="https://..." />
        </Field>
        <Field label="YouTube Video URL (optional)" name="video_url" error={state?.fieldErrors?.video_url}>
          <Input name="video_url" defaultValue={product?.video_url ?? ""} placeholder="https://youtube.com/..." />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Requirements (optional)" name="requirements">
          <Textarea name="requirements" defaultValue={product?.requirements ?? ""} rows={2} placeholder="Node.js 20+, PostgreSQL..." />
        </Field>
        <Field label="Installation Guide (optional)" name="installation_guide">
          <Textarea name="installation_guide" defaultValue={product?.installation_guide ?? ""} rows={2} placeholder="1. Unzip&#10;2. npm install&#10;3. npm run dev" />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
        <Checkbox
          name="submit_for_review"
          defaultChecked={!product || product.status === "published" || product.status === "pending_review"}
          label={autoApprove ? "Publish immediately" : "Submit for admin review & publishing"}
        />
        <SubmitButton className="bg-amber-400 text-ink hover:bg-amber-500">
          {product ? "Save Changes" : "Create Product & Continue to File Upload"}
        </SubmitButton>
      </div>
    </form>
  );
}
