"use client";

import type { ReactNode } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ActionState } from "@/lib/validation/schemas";

/** Generic client wrapper so server pages can render admin forms with feedback. */
export function AdminForm({
  action,
  children,
  submitLabel = "Save",
  className,
  submitVariant,
  resetOnSuccess,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
  submitVariant?: "primary" | "outline" | "danger" | "solid";
  resetOnSuccess?: boolean;
}) {
  return (
    <ActionForm action={action} className={className ?? "space-y-4"} resetOnSuccess={resetOnSuccess}>
      {(s) => (
        <>
          {children}
          {s?.fieldErrors ? (
            <ul className="text-xs text-danger">
              {Object.entries(s.fieldErrors).map(([k, v]) => (v?.length ? <li key={k}>{`${k}: ${v[0]}`}</li> : null))}
            </ul>
          ) : null}
          <SubmitButton variant={submitVariant}>{submitLabel}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
