"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { submitReviewAction } from "@/actions/account";

export function ReviewForm({ productId, existing }: { productId: string; existing: { rating: number; title: string | null; body: string; status: string } | null }) {
  return (
    <ActionForm action={submitReviewAction} className="rounded-xl border border-line bg-white p-5">
      {(state) => (
        <>
          <h3 className="mb-1 font-semibold">{existing ? "Update your review" : "Write a review"}</h3>
          {existing ? <p className="mb-3 text-xs text-muted">Current status: {existing.status}. Edits are re-moderated.</p> : null}
          <input type="hidden" name="product_id" value={productId} />
          <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
            <Field label="Rating" name="rating" error={state?.fieldErrors?.rating}>
              <Select id="rating" name="rating" defaultValue={existing?.rating ?? 5}>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={r}>
                    {r} star{r > 1 ? "s" : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Title" name="title" error={state?.fieldErrors?.title}>
              <Input id="title" name="title" maxLength={120} defaultValue={existing?.title ?? ""} />
            </Field>
          </div>
          <Field label="Review" name="body" className="mt-4" error={state?.fieldErrors?.body}>
            <Textarea id="body" name="body" required minLength={10} maxLength={4000} defaultValue={existing?.body ?? ""} />
          </Field>
          <SubmitButton className="mt-4">Submit review</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
