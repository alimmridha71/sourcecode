import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/auth-forms";
import { Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { googleLoginAction } from "@/actions/auth";
import { getSessionUser } from "@/lib/auth/session";
import { safeRedirectPath } from "@/lib/utils";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

const errors: Record<string, string> = {
  link_expired: "That link is invalid or has expired. Please try again.",
  oauth: "Google sign-in is not available right now.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeRedirectPath(sp.next, "/account");
  if (await getSessionUser()) redirect(next);
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to access your downloads, licenses and membership."
      footer={
        <>
          New here?{" "}
          <Link href={`/register${sp.next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-brand-700">
            Create an account
          </Link>
        </>
      }
    >
      {sp.error && errors[sp.error] ? (
        <Alert tone="error" className="mb-4">
          {errors[sp.error]}
        </Alert>
      ) : null}
      <LoginForm next={next} />
      {googleEnabled ? (
        <form action={googleLoginAction} className="mt-3">
          <input type="hidden" name="next" value={next} />
          <Button variant="outline" size="lg" className="w-full">
            Continue with Google
          </Button>
        </form>
      ) : null}
    </AuthShell>
  );
}
