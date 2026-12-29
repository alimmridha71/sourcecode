import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { appUrl } from "@/lib/env";
import { CreatorOnboardingForm } from "@/components/creator/onboarding-form";

export const metadata = { title: "Complete your page" };

export default async function CreatorOnboardingPage() {
  const user = await requireUser("/account/creator/onboarding");
  return (
    <div className="space-y-4">
      <Link href="/account/creator" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Back to Creator Studio
      </Link>
      <CreatorOnboardingForm
        profile={{
          account_type: user.profile.account_type,
          full_name: user.profile.full_name,
          username: user.profile.username,
          bio: user.profile.bio,
          creator_category: user.profile.creator_category,
          support_price: Number(user.profile.support_price ?? 50),
          avatar_url: user.profile.avatar_url,
          cover_url: user.profile.cover_url,
          social_links: (user.profile.social_links ?? {}) as Record<string, string | null>,
        }}
        appUrl={appUrl()}
      />
    </div>
  );
}
