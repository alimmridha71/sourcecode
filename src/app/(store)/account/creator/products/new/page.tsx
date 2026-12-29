import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getCategories } from "@/lib/data/catalog";
import { getSettings } from "@/lib/data/settings";
import { CreatorProductForm } from "@/components/creator/creator-product-form";

export const metadata = { title: "Upload Digital Product" };

export default async function NewCreatorProductPage() {
  const [user, categories, settings] = await Promise.all([
    requireUser("/account/creator/products/new"),
    getCategories(),
    getSettings(),
  ]);

  if (user.profile.account_type !== "creator") {
    return (
      <div className="rounded-2xl border border-line bg-white p-8 text-center">
        <p className="font-semibold text-ink">Please complete your Creator Page first.</p>
        <Link href="/account/creator" className="mt-3 inline-block text-sm font-semibold text-brand-700 underline">
          Go to Creator Onboarding →
        </Link>
      </div>
    );
  }

  const feeRate = Number(user.profile.commission_rate_override ?? settings.creator.platform_fee_percent);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/account/creator/products" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden /> Back to My Products
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-ink">Upload Digital Product</h1>
      </div>

      <CreatorProductForm
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        autoApprove={settings.creator.auto_approve_products}
        platformFeePercent={feeRate}
      />
    </div>
  );
}
