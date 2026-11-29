import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/auth-forms";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Create account", robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  if (await getSessionUser()) redirect("/account");
  const { email } = await searchParams;
  return (
    <AuthShell
      title="Create your account"
      subtitle="Downloads, licenses and support in one place. Guest purchases made with this email are linked after verification."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand-700">
            Log in
          </Link>
        </>
      }
    >
      <RegisterForm email={email?.slice(0, 254)} />
    </AuthShell>
  );
}
