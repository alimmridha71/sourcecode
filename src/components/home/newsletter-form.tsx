"use client";

import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { subscribeAction } from "@/actions/newsletter";

export function NewsletterForm({ label }: { label: string }) {
  return (
    <ActionForm action={subscribeAction} className="mx-auto mt-6 max-w-md" resetOnSuccess>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="nl-email" className="sr-only">
          Email address
        </label>
        <input id="nl-email" name="email" type="email" required placeholder="you@example.com" className="h-12 flex-1 rounded-lg border border-white/30 bg-white px-4 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-white" />
        <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        <SubmitButton variant="solid" size="lg" className="bg-ink hover:bg-ink-soft">
          {label}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
