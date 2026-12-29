import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { adminUpdateCreatorAction } from "@/actions/admin/creators";
import { Badge, PageHeader, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminCreatorsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const db = createAdminClient();
  const settings = await getSettings();

  let q = db
    .from("profiles")
    .select("id, email, full_name, username, creator_category, support_price, is_verified, is_featured_creator, creator_suspended, commission_rate_override, created_at")
    .eq("account_type", "creator")
    .order("created_at", { ascending: false });

  if (sp.q?.trim()) {
    const term = sp.q.trim().replace(/[,%()]/g, "");
    if (term) q = q.or(`full_name.ilike.%${term}%,username.ilike.%${term}%,email.ilike.%${term}%`);
  }

  const { data: creators } = await q.limit(100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Creators"
        description={`Manage creator pages, verification, featured status & commission overrides (Global fee: ${settings.creator.platform_fee_percent}%)`}
      />

      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search name, @username, or email…" className="h-10 w-72 rounded-lg border border-line bg-white px-3 text-sm" />
        <button className={buttonVariants({ variant: "outline" })}>Search</button>
      </form>

      <Table>
        <thead>
          <tr>
            <th>Creator</th>
            <th>Category / Support</th>
            <th>Platform Fee %</th>
            <th>Status</th>
            <th>Joined</th>
            <th className="text-right">Controls</th>
          </tr>
        </thead>
        <tbody>
          {(creators ?? []).length === 0 ? (
            <tr>
              <td colSpan={6} className="py-8 text-center text-muted">
                No creator accounts yet.
              </td>
            </tr>
          ) : (
            (creators ?? []).map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="font-semibold text-ink">{c.full_name || "Unnamed"}</div>
                  <div className="text-xs text-muted">
                    {c.username ? (
                      <Link href={`/c/${c.username}`} className="text-brand-700 hover:underline">
                        @{c.username}
                      </Link>
                    ) : (
                      "No username"
                    )}{" "}
                    · {c.email}
                  </div>
                </td>
                <td>
                  <div className="text-sm">{c.creator_category || "—"}</div>
                  <div className="text-xs text-muted">৳{Number(c.support_price ?? 50)} / support</div>
                </td>
                <td>
                  <form action={adminUpdateCreatorAction} className="flex items-center gap-1.5">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="mode" value="commission" />
                    <input
                      name="commission_rate_override"
                      type="number"
                      min={0}
                      max={90}
                      step="0.5"
                      defaultValue={c.commission_rate_override ?? ""}
                      placeholder={`${settings.creator.platform_fee_percent}%`}
                      className="h-8 w-20 rounded border border-line px-2 text-xs"
                    />
                    <button className={buttonVariants({ variant: "outline", size: "sm" })}>Save</button>
                  </form>
                </td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {c.is_verified ? <Badge tone="brand">Verified</Badge> : null}
                    {c.is_featured_creator ? <Badge tone="success">Featured</Badge> : null}
                    {c.creator_suspended ? <Badge tone="danger">Suspended</Badge> : <Badge tone="neutral">Active</Badge>}
                  </div>
                </td>
                <td className="text-xs text-muted">{formatDate(c.created_at)}</td>
                <td>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    <form action={adminUpdateCreatorAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="mode" value="verify" />
                      <input type="hidden" name="value" value={String(!c.is_verified)} />
                      <button className={buttonVariants({ variant: "outline", size: "sm" })}>
                        {c.is_verified ? "Unverify" : "Verify"}
                      </button>
                    </form>
                    <form action={adminUpdateCreatorAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="mode" value="feature" />
                      <input type="hidden" name="value" value={String(!c.is_featured_creator)} />
                      <button className={buttonVariants({ variant: "outline", size: "sm" })}>
                        {c.is_featured_creator ? "Unfeature" : "Feature"}
                      </button>
                    </form>
                    <form action={adminUpdateCreatorAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="mode" value="suspend" />
                      <input type="hidden" name="value" value={String(!c.creator_suspended)} />
                      <button className={buttonVariants({ variant: c.creator_suspended ? "outline" : "danger", size: "sm" })}>
                        {c.creator_suspended ? "Unsuspend" : "Suspend"}
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </div>
  );
}
