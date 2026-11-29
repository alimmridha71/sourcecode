import Link from "next/link";
import { after } from "next/server";
import { Download, Mail, MessageCircle, Phone } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/data/settings";
import { Alert, Badge, Card, PageHeader, Pagination, Stat, Table } from "@/components/ui/misc";
import { buttonVariants } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { AdminForm } from "@/components/admin/simple-forms";
import { RowActions } from "@/components/admin/row-actions";
import { formatDate, formatMoney } from "@/lib/utils";
import { fillTemplate, leadStats, productSummary, whatsappLink, type LeadItem, type LeadStatus } from "@/lib/commerce/leads";
import { dispatchLeadWebhooks, leadMessageData } from "@/lib/commerce/leads-server";
import { deleteLeadAction, purgeOldLeadsAction, setLeadStatusAction, testLeadWebhookAction, updateLeadAction } from "@/actions/admin/leads";

export const dynamic = "force-dynamic";
const PER = 30;
const TABS: { id: "open" | LeadStatus | "all"; label: string }[] = [
  { id: "open", label: "Needs follow-up" },
  { id: "incomplete", label: "Incomplete" },
  { id: "contacted", label: "Contacted" },
  { id: "converted", label: "Converted" },
  { id: "lost", label: "Lost" },
  { id: "all", label: "All" },
];
const tone: Record<LeadStatus, "warning" | "brand" | "success" | "neutral"> = { incomplete: "warning", contacted: "brand", converted: "success", lost: "neutral" };

/** Request time, read outside render so the page stays pure. */
function clock() {
  const now = Date.now();
  return { now, monthAgo: new Date(now - 31 * 86400000).toISOString() };
}

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}

function StatusButton({ id, status, label }: { id: string; status: LeadStatus; label: string }) {
  return (
    <form action={setLeadStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold hover:bg-brand-50">{label}</button>
    </form>
  );
}

export default async function IncompleteOrders({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? "open";
  const page = Math.max(1, Number(sp.page) || 1);
  const db = createAdminClient();
  const settings = await getSettings();
  const r = settings.recovery;

  let q = db
    .from("checkout_leads")
    .select("id, name, email, phone, items, total, currency, plan_slug, status, note, order_id, created_at, last_activity_at, contacted_at, webhook_sent_at, orders(order_number)", { count: "exact" });
  if (tab === "open") q = q.in("status", ["incomplete", "contacted"]);
  else if (tab !== "all") q = q.eq("status", tab);
  if (sp.q) {
    const t = sp.q.replace(/[%_,()]/g, " ").trim().slice(0, 80);
    if (t) q = q.or(`name.ilike.%${t}%,email.ilike.%${t}%,phone.ilike.%${t}%`);
  }
  const { now, monthAgo } = clock();
  const [{ data: leads, count }, { data: recent }] = await Promise.all([
    q.order("last_activity_at", { ascending: false }).range((page - 1) * PER, page * PER - 1),
    db.from("checkout_leads").select("status, total, created_at").gte("created_at", monthAgo).limit(5000),
  ]);
  const stats = leadStats((recent ?? []).map((x) => ({ ...x, total: Number(x.total) })));
  const href = (p: number) => `/admin/incomplete-orders?${new URLSearchParams({ tab, ...(sp.q ? { q: sp.q } : {}), page: String(p) })}`;

  // Leads that went quiet get pushed to the webhook (if one is set) without needing a cron.
  after(() => dispatchLeadWebhooks().catch(() => undefined));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incomplete orders"
        description="People who typed their details at checkout but didn't pay. Call or WhatsApp them to finish the sale — a lead turns Converted automatically when they pay."
        actions={
          <a href="/admin/incomplete-orders/export" className={buttonVariants({ variant: "outline" })}>
            <Download aria-hidden /> Export CSV
          </a>
        }
      />
      {!r?.enabled ? <Alert tone="warning" title="Tracking is off">Turn it on in Admin → Settings → Incomplete orders tracker.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Today" value={`${stats.today.open} open`} hint={`${stats.today.total} started · ${stats.today.converted} converted`} />
        <Stat label="This week" value={`${stats.week.open} open`} hint={`${stats.week.total} started · ${stats.week.converted} converted`} />
        <Stat label="This month" value={`${stats.month.open} open`} hint={`${stats.month.total} started · ${stats.month.converted} converted`} />
        <Stat label="Recovery rate (31 days)" value={`${stats.recoveryRate}%`} hint="Leads that ended in a paid order" />
        <Stat label="Waiting to be recovered" value={formatMoney(stats.openValue, "BDT")} hint="Value of open leads (31 days)" />
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Lead status">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/admin/incomplete-orders?tab=${t.id}${sp.q ? `&q=${encodeURIComponent(sp.q)}` : ""}`}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${t.id === tab ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-brand-50"}`}
            aria-current={t.id === tab ? "page" : undefined}
          >
            {t.label}
          </Link>
        ))}
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="tab" value={tab} />
          <input name="q" defaultValue={sp.q} placeholder="Name, phone or email" aria-label="Search leads" className="h-9 w-56 rounded-lg border border-line bg-white px-3 text-sm" />
          <button className={buttonVariants({ variant: "outline", size: "sm" })}>Search</button>
        </form>
      </nav>

      <Table>
        <thead>
          <tr>
            <th>Customer</th>
            <th>Wanted to buy</th>
            <th>Last activity</th>
            <th>Status</th>
            <th className="text-right">Follow up</th>
          </tr>
        </thead>
        <tbody>
          {(leads ?? []).map((l) => {
            const items = (Array.isArray(l.items) ? l.items : []) as LeadItem[];
            const msg = fillTemplate(r?.whatsapp_template ?? "", leadMessageData({ ...l, total: Number(l.total) }, settings.brand.name));
            const wa = whatsappLink(l.phone, msg);
            const open = l.status === "incomplete" || l.status === "contacted";
            return (
              <tr key={l.id} className="align-top">
                <td>
                  <div className="font-semibold">{l.name || "—"}</div>
                  {l.phone ? <div className="font-mono text-xs">{l.phone}</div> : null}
                  {l.email ? <div className="text-xs text-muted">{l.email}</div> : null}
                </td>
                <td className="max-w-64">
                  <div className="font-medium">{productSummary(items) || "—"}</div>
                  <div className="text-xs text-muted">{formatMoney(Number(l.total), l.currency === "USD" ? "USD" : "BDT")}</div>
                </td>
                <td className="whitespace-nowrap">
                  {ago(l.last_activity_at, now)}
                  <div className="text-xs text-muted">started {formatDate(l.created_at, true)}</div>
                </td>
                <td>
                  <Badge tone={tone[l.status as LeadStatus]}>{l.status}</Badge>
                  {l.orders?.order_number && l.order_id ? (
                    <Link href={`/admin/orders/${l.order_id}`} className="mt-1 block font-mono text-xs text-brand-700">
                      {l.orders.order_number}
                    </Link>
                  ) : null}
                  {l.webhook_sent_at ? <div className="mt-1 text-xs text-muted">sent to webhook</div> : null}
                </td>
                <td>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {l.phone ? (
                      <a href={`tel:${l.phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold hover:bg-brand-50">
                        <Phone className="size-3.5" aria-hidden /> Call
                      </a>
                    ) : null}
                    {wa ? (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-green-200 bg-green-50 px-2.5 text-xs font-semibold text-success hover:bg-green-100">
                        <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                      </a>
                    ) : null}
                    {l.email ? (
                      <a href={`mailto:${l.email}?subject=${encodeURIComponent(`Your ${settings.brand.name} order`)}&body=${encodeURIComponent(msg)}`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold hover:bg-brand-50">
                        <Mail className="size-3.5" aria-hidden /> Email
                      </a>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                    {l.status === "incomplete" ? <StatusButton id={l.id} status="contacted" label="Mark contacted" /> : null}
                    {open ? <StatusButton id={l.id} status="lost" label="Lost" /> : <StatusButton id={l.id} status="incomplete" label="Reopen" />}
                    <RowActions deleteAction={deleteLeadAction} id={l.id} confirm={`Delete the lead for ${l.name || l.phone || l.email}?`} />
                  </div>
                  <details className="mt-1.5 text-right">
                    <summary className="cursor-pointer text-xs font-semibold text-brand-700">{l.note ? "Note ✎" : "Add note"}</summary>
                    <div className="mt-2 rounded-lg border border-line bg-surface p-3 text-left">
                      <AdminForm action={updateLeadAction} className="space-y-2">
                        <input type="hidden" name="id" value={l.id} />
                        <Field label="Status" name="status">
                          <Select id={`st-${l.id}`} name="status" defaultValue={l.status}>
                            <option value="incomplete">Incomplete</option>
                            <option value="contacted">Contacted</option>
                            <option value="converted">Converted</option>
                            <option value="lost">Lost</option>
                          </Select>
                        </Field>
                        <Field label="Note (only admins see this)" name="note">
                          <Textarea id={`n-${l.id}`} name="note" rows={2} defaultValue={l.note ?? ""} />
                        </Field>
                      </AdminForm>
                    </div>
                  </details>
                </td>
              </tr>
            );
          })}
          {!leads?.length ? (
            <tr>
              <td colSpan={5} className="py-10 text-center text-sm text-muted">
                No leads here yet. They appear as soon as someone types a phone number or email at checkout.
              </td>
            </tr>
          ) : null}
        </tbody>
      </Table>
      <Pagination page={page} pages={Math.ceil((count ?? 0) / PER)} hrefFor={href} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Automation webhook (n8n, Make, Zapier)</h2>
          <p className="mt-1 text-sm text-muted">
            {r?.webhook_url ? (
              <>
                Each lead is sent once after {r.webhook_delay_minutes} minutes without activity, with the WhatsApp message already written. Use it to send an automatic WhatsApp/SMS/email.
              </>
            ) : (
              <>Not set. Add webhook_url in Admin → Settings → Incomplete orders tracker to send leads to an automation automatically.</>
            )}
          </p>
          <div className="mt-3">
            <AdminForm action={testLeadWebhookAction} submitLabel="Send test lead" submitVariant="outline">
              <span />
            </AdminForm>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold">Clean up</h2>
          <p className="mt-1 text-sm text-muted">Delete converted and lost leads older than 90 days (customer data should not be kept longer than needed).</p>
          <form action={purgeOldLeadsAction} className="mt-3">
            <button className={buttonVariants({ variant: "outline" })}>Delete old closed leads</button>
          </form>
        </Card>
      </div>
    </div>
  );
}
