import { Phone, PhoneCall, Trash2 } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteCallbackAction, updateCallbackStatusAction } from "@/actions/admin/callbacks";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

type CallbackMeta = { name?: string; phone?: string; topic?: string; status?: string };

const toneByStatus = {
  pending: "warning",
  called: "brand",
  resolved: "success",
} as const;

export default async function AdminCallbacksPage() {
  const { data } = await createAdminClient()
    .from("audit_logs")
    .select("id, action, metadata, created_at")
    .eq("entity_type", "callback_request")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (data ?? []).map((r) => {
    const m = (r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata) ? r.metadata : {}) as CallbackMeta;
    const status = (m.status === "called" || m.status === "resolved" ? m.status : "pending") as "pending" | "called" | "resolved";
    return {
      id: r.id,
      name: String(m.name ?? "Customer"),
      phone: String(m.phone ?? ""),
      topic: String(m.topic ?? ""),
      status,
      created_at: r.created_at,
    };
  });

  const pendingCount = rows.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Call Center & Callback Requests"
        description={`${rows.length} total requests · ${pendingCount} pending`}
      />

      {rows.length === 0 ? (
        <EmptyState
          title="No callback requests yet"
          description="When visitors submit a callback request from the Call Center widget, it will appear here."
        />
      ) : (
        <div className="grid gap-4">
          {rows.map((r) => {
            const digits = r.phone.replace(/[^0-9]/g, "");
            const wa = digits.startsWith("01") ? `88${digits}` : digits;
            return (
              <Card key={r.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PhoneCall className="size-4 text-brand-600" aria-hidden />
                      <span className="font-bold text-ink">{r.name}</span>
                      <Badge tone={toneByStatus[r.status]}>{r.status}</Badge>
                      <span className="text-xs text-muted">{formatDate(r.created_at)}</span>
                    </div>
                    <p className="text-sm font-medium text-ink">
                      <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                        <Phone className="size-3.5" aria-hidden /> {r.phone}
                      </a>
                      {wa.length >= 10 ? (
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-3 text-xs font-semibold text-[#16a34a] hover:underline"
                        >
                          WhatsApp
                        </a>
                      ) : null}
                    </p>
                    <p className="text-sm text-ink-soft">{r.topic}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(["pending", "called", "resolved"] as const).map((st) => (
                      <form key={st} action={updateCallbackStatusAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value={st} />
                        <button
                          type="submit"
                          disabled={r.status === st}
                          className={
                            r.status === st
                              ? "rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white opacity-90"
                              : "rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink hover:bg-zinc-50"
                          }
                        >
                          {st.charAt(0).toUpperCase() + st.slice(1)}
                        </button>
                      </form>
                    ))}
                    <form action={deleteCallbackAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <button
                        type="submit"
                        aria-label="Delete request"
                        className="rounded-lg border border-line p-1.5 text-muted hover:border-red-200 hover:bg-red-50 hover:text-danger"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </form>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
