/**
 * Incomplete orders tracker — pure helpers (no I/O), shared by the capture API,
 * the admin page, the CSV export and the webhook sender.
 */

export type LeadStatus = "incomplete" | "contacted" | "converted" | "lost";
export type LeadItem = { title: string; slug: string | null; price: number; quantity: number };

/** Last 10 digits of a phone number, so +8801712345678 and 01712345678 match. Mirrors SQL public.phone_key(). */
export function phoneKey(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

/** WhatsApp wants an international number without "+". Bangladeshi local numbers (01XXXXXXXXX) get 880. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("01")) d = `88${d}`;
  else if (d.length === 10 && d.startsWith("1")) d = `880${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** Replaces {name}, {product}, {total}, {link}, {site} in an admin-written template. Unknown placeholders stay as they are. */
export function fillTemplate(template: string, data: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in data ? data[key] : m));
}

export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const n = whatsappNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}

export function productSummary(items: LeadItem[]): string {
  if (!items.length) return "";
  const first = items[0].title;
  return items.length > 1 ? `${first} + ${items.length - 1} more` : first;
}

type StatRow = { status: LeadStatus; total: number; created_at: string };

/** Today / this week / this month counts plus recovery rate and money still on the table. */
export function leadStats(rows: StatRow[], now = new Date()) {
  // Bangladesh time (UTC+6) decides what "today" is.
  const offset = 6 * 3600000;
  const local = new Date(now.getTime() + offset);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset;
  const weekStart = dayStart - ((local.getUTCDay() + 1) % 7) * 86400000; // week starts Saturday
  const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset;
  const bucket = (from: number) => {
    const r = rows.filter((x) => new Date(x.created_at).getTime() >= from);
    const open = r.filter((x) => x.status === "incomplete" || x.status === "contacted").length;
    const converted = r.filter((x) => x.status === "converted").length;
    return { total: r.length, open, converted };
  };
  const decided = rows.filter((r) => r.status !== "incomplete" && r.status !== "contacted");
  const converted = rows.filter((r) => r.status === "converted").length;
  return {
    today: bucket(dayStart),
    week: bucket(weekStart),
    month: bucket(monthStart),
    recoveryRate: rows.length ? Math.round((converted / rows.length) * 100) : 0,
    decided: decided.length,
    openValue: rows.filter((r) => r.status === "incomplete" || r.status === "contacted").reduce((s, r) => s + Number(r.total || 0), 0),
  };
}

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // Stop spreadsheet formula injection (=, +, -, @ at the start of a cell).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Only https webhooks to public hosts (n8n, Make, Zapier…). */
export function isAllowedWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h.startsWith("[")) return false; // no raw IPs
    return h.includes(".");
  } catch {
    return false;
  }
}
