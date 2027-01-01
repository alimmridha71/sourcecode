import Link from "next/link";
import { ArrowLeft, ExternalLink, Package, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getCreatorDashboardData } from "@/lib/data/creators";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { cn, formatDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "My Digital Products" };

const statusTone: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  published: "success",
  pending_review: "warning",
  rejected: "danger",
  draft: "neutral",
  archived: "neutral",
};

export default async function CreatorProductsPage() {
  const user = await requireUser("/account/creator/products");
  if (user.profile.account_type !== "creator") {
    return (
      <div className="rounded-2xl border border-line bg-white p-8 text-center">
        <p className="font-semibold text-ink">Activate your Creator Account first to upload digital products.</p>
        <Link href="/account/creator" className={cn(buttonVariants(), "mt-4 bg-amber-400 text-ink hover:bg-amber-500")}>
          Complete Your Page
        </Link>
      </div>
    );
  }

  const data = await getCreatorDashboardData(user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/account/creator" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
            <ArrowLeft className="size-3.5" aria-hidden /> Creator Studio
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-ink">My Digital Products</h1>
        </div>
        <Link href="/account/creator/products/new" className={cn(buttonVariants(), "bg-amber-400 text-ink hover:bg-amber-500")}>
          <Plus className="size-4" aria-hidden /> Upload Digital Product
        </Link>
      </div>

      {data.products.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white p-10 text-center shadow-[var(--shadow-card)]">
          <Package className="mx-auto size-10 text-muted" aria-hidden />
          <h2 className="mt-3 text-lg font-bold text-ink">No digital products yet</h2>
          <p className="mt-1 text-sm text-muted">Upload your first template, source code, e-book, or UI kit to start earning.</p>
          <Link href="/account/creator/products/new" className={cn(buttonVariants(), "mt-5 bg-amber-400 text-ink hover:bg-amber-500")}>
            <Plus className="size-4" aria-hidden /> Upload Product
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {data.products.map((p) => (
            <div key={p.id} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-white p-5 shadow-[var(--shadow-card)] sm:flex-row sm:items-center">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-base font-bold text-ink">{p.title}</h2>
                  <Badge tone={statusTone[p.status] ?? "neutral"}>{p.status.replace("_", " ")}</Badge>
                </div>
                <p className="text-xs text-muted">
                  Price: <strong className="text-ink">{formatMoney(Number(p.effective_price), "BDT")}</strong> · Sales:{" "}
                  <strong className="text-ink">{p.sales_count}</strong> · Version: v{p.current_version} · Updated {formatDate(p.updated_at)}
                </p>
                {p.status === "rejected" && p.rejection_reason ? (
                  <p className="text-xs text-danger">Reason: {p.rejection_reason}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {p.status === "published" ? (
                  <Link href={`/products/${p.slug}`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    View <ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                ) : null}
                <Link href={`/account/creator/products/${p.id}`} className={buttonVariants({ size: "sm" })}>
                  Edit &amp; Files
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
