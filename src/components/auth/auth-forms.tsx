"use client";

import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { forgotPasswordAction, loginAction, registerAction, resetPasswordAction } from "@/actions/auth";

export function LoginForm({ next }: { next: string }) {
  return (
    <ActionForm action={loginAction} className="space-y-4">
      {(s) => (
        <>
          <input type="hidden" name="next" value={next} />
          <Field label="Email" name="email" error={s?.fieldErrors?.email}>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Password" name="password" error={s?.fieldErrors?.password}>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <div className="text-right text-sm">
            <Link href="/forgot-password" className="text-brand-700 hover:underline">
              Forgot password?
            </Link>
          </div>
          <SubmitButton className="w-full" size="lg" pendingText="Logging in…">
            Log in
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function RegisterForm({ email }: { email?: string }) {
  return (
    <ActionForm action={registerAction} className="space-y-4">
      {(s) =>
        s?.ok ? null : (
          <>
            <Field label="Full name" name="full_name" error={s?.fieldErrors?.full_name}>
              <Input id="full_name" name="full_name" autoComplete="name" required />
            </Field>
            <Field label="Email" name="email" error={s?.fieldErrors?.email}>
              <Input id="email" name="email" type="email" autoComplete="email" defaultValue={email} required />
            </Field>
            <Field label="Password" name="password" hint="At least 8 characters with a letter and a number" error={s?.fieldErrors?.password}>
              <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
            </Field>
            <p className="text-xs text-muted">
              By creating an account you agree to our <Link href="/pages/terms" className="underline">terms</Link> and <Link href="/pages/privacy" className="underline">privacy policy</Link>.
            </p>
            <SubmitButton className="w-full" size="lg" pendingText="Creating account…">
              Create account
            </SubmitButton>
          </>
        )
      }
    </ActionForm>
  );
}

export function ForgotForm() {
  return (
    <ActionForm action={forgotPasswordAction} className="space-y-4">
      {(s) => (
        <>
          <Field label="Email" name="email" error={s?.fieldErrors?.email}>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <SubmitButton className="w-full" size="lg">
            Send reset link
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ResetForm() {
  return (
    <ActionForm action={resetPasswordAction} className="space-y-4">
      {(s) => (
        <>
          <Field label="New password" name="password" error={s?.fieldErrors?.password}>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
          <Field label="Confirm password" name="confirm" error={s?.fieldErrors?.confirm}>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
          </Field>
          <SubmitButton className="w-full" size="lg">
            Update password
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
