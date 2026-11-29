import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, Inbox, Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-[var(--radius-card)] border border-line bg-white shadow-[var(--shadow-card)]", className)} {...props} />;
}

const badgeTones = {
  neutral: "bg-surface text-ink-soft border-line",
  brand: "bg-brand-50 text-brand-700 border-brand-100",
  success: "bg-green-50 text-success border-green-200",
  warning: "bg-amber-50 text-warning border-amber-200",
  danger: "bg-red-50 text-danger border-red-200",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof badgeTones }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", badgeTones[tone], className)} {...props} />;
}

const statusTone: Record<string, keyof typeof badgeTones> = {
  paid: "success",
  succeeded: "success",
  active: "success",
  approved: "success",
  published: "success",
  resolved: "success",
  sent: "success",
  pending: "warning",
  initiated: "warning",
  open: "warning",
  awaiting_staff: "warning",
  awaiting_customer: "brand",
  draft: "neutral",
  queued: "neutral",
  skipped: "neutral",
  archived: "neutral",
  closed: "neutral",
  cancelled: "neutral",
  expired: "neutral",
  failed: "danger",
  rejected: "danger",
  revoked: "danger",
  refunded: "danger",
  partially_refunded: "warning",
  suspended: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone[status] ?? "neutral"}>{status.replace(/_/g, " ")}</Badge>;
}

const alertTones = {
  info: { cls: "border-brand-100 bg-brand-50 text-brand-800", Icon: Info },
  success: { cls: "border-green-200 bg-green-50 text-success", Icon: CheckCircle2 },
  error: { cls: "border-red-200 bg-red-50 text-danger", Icon: AlertCircle },
  warning: { cls: "border-amber-200 bg-amber-50 text-warning", Icon: AlertCircle },
};

export function Alert({ tone = "info", title, children, className }: { tone?: keyof typeof alertTones; title?: string; children?: ReactNode; className?: string }) {
  const { cls, Icon } = alertTones[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex gap-3 rounded-lg border px-4 py-3 text-sm", cls, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5" : ""}>{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-line bg-white px-6 py-14 text-center">
      <Inbox className="mb-3 size-10 text-brand-200" aria-hidden />
      <p className="font-semibold">{title}</p>
      {description ? <p className="mt-1 max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Stars({ rating, size = 14, className }: { rating: number; size?: number; className?: string }) {
  const r = Math.round(Number(rating) * 2) / 2;
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${Number(rating).toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} style={{ width: size, height: size }} className={i <= r ? "fill-amber-400 text-amber-400" : "fill-line text-line"} aria-hidden />
      ))}
    </span>
  );
}

export function Pagination({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (p: number) => string }) {
  if (pages <= 1) return null;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
      {page > 1 ? (
        <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm hover:bg-brand-50" href={hrefFor(page - 1)}>
          Previous
        </Link>
      ) : null}
      {nums.map((n, i) => (
        <span key={n} className="contents">
          {i > 0 && n - nums[i - 1] > 1 ? <span className="px-1 text-muted">…</span> : null}
          <Link
            aria-current={n === page ? "page" : undefined}
            className={cn("min-w-10 rounded-lg border px-3 py-2 text-center text-sm", n === page ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white hover:bg-brand-50")}
            href={hrefFor(n)}
          >
            {n}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm hover:bg-brand-50" href={hrefFor(page + 1)}>
          Next
        </Link>
      ) : null}
    </nav>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-[var(--radius-card)] border border-line bg-white", className)}>
      <table className="w-full min-w-[640px] text-left text-sm [&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_th]:bg-surface [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted">
        {children}
      </table>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </Card>
  );
}
