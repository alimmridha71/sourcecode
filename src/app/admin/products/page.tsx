import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, Pagination, StatusBadge, Table, Badge } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatMoney } from "@/lib/utils";
import { RowActions } from "@/components/admin/row-actions";
import { deleteProductAction } from "@/actions/admin/products";
import { adminReviewProductAction } from "@/actions/admin/creators";

export const dynamic = "force-dynamic";
const PER = 25;

export default async function AdminProducts({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  let q = db.from("products").select("id, title, slug, status, effective_price, sales_count, is_featured, is_demo, membership_eligible, updated_at, categories(name)", { count: "exact" });
  if (sp.q) q = q.ilike("title", `%${sp.q.replace(/[%_,()]/g, " ").slice(0, 80)}%`);
  if (sp.status && ["draft", "pending_review", "published", "rejected", "archived"].includes(sp.status)) q = q.eq("status", sp.status as "draft");
  const { data, count } = await q.order("updated_at", { ascending: false }).range((page - 1) * PER, page * PER - 1);
  const qs = (p: number) => `/admin/products?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.status ? { status: sp.status } : {}), page: String(p) })}`;

  return (
    <div>
      <PageHeader title="Products" description={`${count ?? 0} products`} actions={<Link href="/admin/products/new" className={buttonVariants()}>Add product</Link>} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search title…" className="h-10 w-64 rounded-lg border border-line bg-white px-3 text-sm" />
        <select name="status" defaultValue={sp.status ?? ""} className="h-10 rounded-lg border border-line bg-white px-2 text-sm">
          <option value="">All statuses</option>
          <option value="pending_review">Pending review</option>
          <option value="published">Published</option>
          <option value="rejected">Rejected</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <button className={buttonVariants({ variant: "outline" })}>Filter</button>
      </form>
      <Table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Category</th>
            <th>Price</th>
            <th>Sales</th>
            <th>Status</th>
            <th>Updated</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((p) => (
            <tr key={p.id}>
              <td>
                <Link href={`/admin/products/${p.id}`} className="font-semibold hover:text-brand-700">
                  {p.title}
                </Link>
                <div className="mt-1 flex gap-1">
                  {p.is_featured ? <Badge tone="brand">featured</Badge> : null}
                  {p.membership_eligible ? <Badge>members</Badge> : null}
                  {p.is_demo ? <Badge tone="warning">demo</Badge> : null}
                </div>
              </td>
              <td>{p.categories?.name ?? "—"}</td>
              <td>{formatMoney(Number(p.effective_price))}</td>
              <td>{p.sales_count}</td>
              <td>
                <StatusBadge status={p.status} />
              </td>
              <td>{formatDate(p.updated_at)}</td>
              <td>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {p.status === "pending_review" ? (
                    <>
                      <form action={adminReviewProductAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="decision" value="approve" />
                        <button className={buttonVariants({ size: "sm" })}>Approve</button>
                      </form>
                      <form action={adminReviewProductAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <button className={buttonVariants({ variant: "danger", size: "sm" })}>Reject</button>
                      </form>
                    </>
                  ) : null}
                  <RowActions editHref={`/admin/products/${p.id}`} deleteAction={deleteProductAction} id={p.id} confirm={`Delete “${p.title}”? Products that have sales are archived instead, so buyers keep their downloads.`} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={qs} />
    </div>
  );
}
