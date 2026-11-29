import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPage() {
  return (
    <AuthShell title="Reset your password" subtitle="We'll email you a secure link to choose a new password." footer={<Link href="/login" className="font-semibold text-brand-700">Back to log in</Link>}>
      <ForgotForm />
    </AuthShell>
  );
}
