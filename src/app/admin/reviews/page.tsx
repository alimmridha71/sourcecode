import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminForm } from "@/components/admin/simple-forms";
import { Badge, PageHeader, Stars, StatusBadge } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/form";
import { moderateReviewAction, respondReviewAction } from "@/actions/admin/catalog-extras";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminReviews({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "pending" } = await searchParams;
  const db = createAdminClient();
  let q = db.from("reviews").select("*, products(title, slug), profiles(email)").order("created_at", { ascending: false }).limit(100);
  if (["pending", "approved", "rejected"].includes(status)) q = q.eq("status", status as "pending");
  const { data } = await q;
  return (
    <div>
      <PageHeader title="Reviews" />
      <div className="mb-4 flex gap-2 text-sm">
        {["pending", "approved", "rejected", "all"].map((s) => (
          <Link key={s} href={`/admin/reviews?status=${s}`} className={`rounded-full border px-3 py-1 ${status === s ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white"}`}>
            {s}
          </Link>
        ))}
      </div>
      <ul className="space-y-3">
        {(data ?? []).map((r) => (
          <li key={r.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Stars rating={r.rating} />
                <span className="font-semibold">{r.title}</span>
                <StatusBadge status={r.status} />
                {r.is_demo ? <Badge>demo</Badge> : <Badge tone="success">verified purchaser</Badge>}
              </div>
              <span className="text-xs text-muted">
                {r.reviewer_name} {r.profiles?.email ? `(${r.profiles.email})` : ""} · {formatDate(r.created_at)}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              on <Link href={`/products/${r.products?.slug}`} className="text-brand-700">{r.products?.title}</Link>
            </p>
            <p className="mt-2 text-sm">{r.body}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(["approve", "reject", "delete"] as const).map((a) => (
                <form key={a} action={moderateReviewAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="action" value={a} />
                  <button className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${a === "delete" ? "border-red-200 text-danger" : "border-line"} hover:bg-brand-50`}>{a}</button>
                </form>
              ))}
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-semibold text-brand-700">{r.admin_response ? "Edit response" : "Respond"}</summary>
              <div className="mt-2">
                <AdminForm action={respondReviewAction} submitLabel="Save response" submitVariant="outline">
                  <input type="hidden" name="id" value={r.id} />
                  <Textarea name="admin_response" rows={2} defaultValue={r.admin_response ?? ""} aria-label="Response" />
                </AdminForm>
              </div>
            </details>
          </li>
        ))}
        {!data?.length ? <li className="text-sm text-muted">No reviews in this view.</li> : null}
      </ul>
    </div>
  );
}
