import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Card, EmptyState, PageHeader, Stars, StatusBadge } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function MyReviewsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: reviews }, { data: ents }] = await Promise.all([
    supabase.from("reviews").select("*, products(title, slug)").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("entitlements").select("product_id, products(title, slug)").eq("user_id", user.id).eq("source", "purchase").eq("status", "active"),
  ]);
  const reviewed = new Set((reviews ?? []).map((r) => r.product_id));
  const pending = (ents ?? []).filter((e) => !reviewed.has(e.product_id) && e.products);

  return (
    <div>
      <PageHeader title="Reviews" description="Only verified purchasers can review. Reviews are published after moderation." />
      {pending.length ? (
        <Card className="mb-6 p-5">
          <h2 className="mb-2 font-semibold">Waiting for your review</h2>
          <ul className="flex flex-wrap gap-2">
            {pending.map((e) => (
              <li key={e.product_id}>
                <Link href={`/products/${e.products!.slug}#reviews`} className="rounded-full bg-brand-50 px-3 py-1.5 text-sm text-brand-700">
                  {e.products!.title}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {reviews?.length ? (
        <ul className="space-y-3">
          {reviews.map((r) => (
            <li key={r.id} className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/products/${r.products?.slug}`} className="font-semibold hover:text-brand-700">
                  {r.products?.title}
                </Link>
                <StatusBadge status={r.status} />
              </div>
              <Stars rating={r.rating} className="mt-2" />
              <p className="mt-2 text-sm">{r.body}</p>
              <p className="mt-2 text-xs text-muted">{formatDate(r.created_at)}</p>
              {r.admin_response ? <p className="mt-2 rounded bg-brand-50 p-2 text-sm text-brand-800">Response: {r.admin_response}</p> : null}
            </li>
          ))}
        </ul>
      ) : !pending.length ? (
        <EmptyState title="No reviews yet" />
      ) : null}
    </div>
  );
}
