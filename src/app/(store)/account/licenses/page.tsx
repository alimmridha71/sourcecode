import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { deactivateLicenseDomainAction } from "@/actions/account";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export default async function LicensesPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: licenses } = await supabase
    .from("licenses")
    .select("*, products(title, slug), license_activations(id, domain, activated_at, deactivated_at)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  return (
    <div>
      <PageHeader title="My Licenses" description="Activate a license on your domain from your installed product, or via POST /api/licenses with your key and domain." />
      {licenses?.length ? (
        <ul className="space-y-4">
          {licenses.map((l) => {
            const active = l.license_activations.filter((a) => !a.deactivated_at);
            return (
              <li key={l.id}>
                <Card className="p-5">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div>
                      <p className="font-semibold">{l.products?.title}</p>
                      <p className="mt-1 select-all font-mono text-sm tracking-wide text-brand-700">{l.license_key}</p>
                      <p className="mt-1 text-xs text-muted">
                        {l.license_type} license · purchased {formatDate(l.created_at)} · expires {l.expires_at ? formatDate(l.expires_at) : "never"}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={l.status} />
                      <p className="mt-1 text-xs text-muted">
                        Activations: {active.length} / {l.max_activations === 0 ? "∞" : l.max_activations}
                      </p>
                    </div>
                  </div>
                  {active.length ? (
                    <ul className="mt-4 divide-y divide-line rounded-lg border border-line text-sm">
                      {active.map((a) => (
                        <li key={a.id} className="flex items-center justify-between p-2.5">
                          <span className="font-mono">{a.domain}</span>
                          <span className="text-xs text-muted">since {formatDate(a.activated_at)}</span>
                          <form action={deactivateLicenseDomainAction}>
                            <input type="hidden" name="activationId" value={a.id} />
                            <button className="text-xs font-semibold text-danger">Deactivate</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-muted">Not activated on any domain.</p>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No licenses yet" description="A license key is issued for every purchased product." />
      )}
    </div>
  );
}
