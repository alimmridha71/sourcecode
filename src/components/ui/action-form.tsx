"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { Alert } from "@/components/ui/misc";
import type { ActionState } from "@/lib/validation/schemas";

/**
 * Progressive-enhancement form wrapper for server actions that return ActionState.
 * Shows success/error feedback and exposes field errors via render prop.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode | ((state: ActionState) => ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state?.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form ref={formRef} action={formAction} className={className}>
      {state?.error ? (
        <Alert tone="error" className="mb-4">
          {state.error}
        </Alert>
      ) : null}
      {state?.ok && state.message ? (
        <Alert tone="success" className="mb-4">
          {state.message}
        </Alert>
      ) : null}
      {typeof children === "function" ? children(state) : children}
    </form>
  );
}
