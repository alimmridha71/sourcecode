import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { DownloadButton } from "@/components/dashboard/download-button";
import { Alert, Badge, EmptyState, PageHeader, StatusBadge } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function DownloadsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const now = new Date();
  const [{ data: ents }, { data: mems }] = await Promise.all([
    supabase
      .from("entitlements")
      .select("id, status, source, downloads_used, download_limit, expires_at, created_at, products(id, slug, title, thumbnail_url, current_version, product_versions(id, version, is_current, created_at))")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase.from("memberships").select("id, expires_at, status, plan_id, membership_plans(name, all_eligible_products, daily_download_limit, membership_products(product_id))").eq("user_id", user.id).eq("status", "active"),
  ]);

  const activeMems = (mems ?? []).filter((m) => !m.expires_at || new Date(m.expires_at) > now);
  const ownedIds = new Set((ents ?? []).map((e) => e.products?.id));
  let memberProducts: { id: string; slug: string; title: string; thumbnail_url: string | null; current_version: string }[] = [];
  if (activeMems.length) {
    const all = activeMems.some((m) => m.membership_plans?.all_eligible_products);
    const ids = activeMems.flatMap((m) => m.membership_plans?.membership_products.map((x) => x.product_id) ?? []);
    let q = supabase.from("products").select("id, slug, title, thumbnail_url, current_version").eq("status", "published").eq("membership_eligible", true);
    if (!all) q = q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const { data } = await q.order("title").limit(200);
    memberProducts = (data ?? []).filter((p) => !ownedIds.has(p.id));
  }

  return (
    <div>
      <PageHeader title="My Downloads" description="Download links are generated on demand and expire after a few minutes." />
      {error ? <Alert tone="error" className="mb-4">{error.slice(0, 200)}</Alert> : null}

      {ents?.length ? (
        <ul className="space-y-3">
          {ents.map((e) => {
            const p = e.products;
            if (!p) return null;
            const expired = e.status !== "active" || (e.expires_at && new Date(e.expires_at) <= now);
            const remaining = e.download_limit == null ? "Unlimited" : Math.max(e.download_limit - e.downloads_used, 0);
            const versions = [...p.product_versions].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
            return (
              <li key={e.id} className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.thumbnail_url ? <img src={p.thumbnail_url} alt="" className="h-16 w-24 rounded-lg object-cover object-top" /> : <div className="h-16 w-24 rounded-lg bg-brand-50" />}
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${p.slug}`} className="font-semibold hover:text-brand-700">
                    {p.title}
                  </Link>
                  <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <span>Version {p.current_version}</span>
                    <span>Purchased {formatDate(e.created_at)}</span>
                    <span>Downloads: {e.downloads_used}</span>
                    <span>Remaining: {remaining}</span>
                    {e.expires_at ? <span>Access until {formatDate(e.expires_at)}</span> : null}
                    {e.source === "admin_grant" ? <Badge tone="brand">Granted</Badge> : null}
                  </p>
                </div>
                {expired ? <StatusBadge status={e.status === "active" ? "expired" : e.status} /> : <DownloadButton productId={p.id} versions={versions} />}
              </li>
            );
          })}
        </ul>
      ) : !memberProducts.length ? (
        <EmptyState title="No downloads yet" description="Products you buy (or get through a membership) appear here." action={<Link href="/products" className="font-semibold text-brand-700">Browse products</Link>} />
      ) : null}

      {memberProducts.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Included with your membership</h2>
          <p className="mb-3 text-sm text-muted">
            {activeMems.map((m) => m.membership_plans?.name).join(", ")}
            {activeMems[0]?.membership_plans?.daily_download_limit ? ` · up to ${activeMems[0].membership_plans.daily_download_limit} downloads per 24 hours` : ""}
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {memberProducts.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
                <Link href={`/products/${p.slug}`} className="line-clamp-2 flex-1 text-sm font-medium hover:text-brand-700">
                  {p.title}
                </Link>
                <DownloadButton productId={p.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
