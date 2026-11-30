import { NextResponse, type NextRequest } from "next/server";

/**
 * Receives Content-Security-Policy-Report-Only violation reports (report-uri).
 * Logged (truncated) to Workers logs so the strict policy can be enforced once clean.
 * Never stores report bodies; accepts at most 8 KB.
 */
export async function POST(req: NextRequest) {
  const text = (await req.text().catch(() => "")).slice(0, 8192);
  try {
    const body = JSON.parse(text) as { "csp-report"?: Record<string, unknown> } | Record<string, unknown>[];
    const reports = Array.isArray(body) ? body.map((r) => (r as { body?: Record<string, unknown> }).body ?? r) : [body["csp-report"] ?? body];
    for (const r of reports.slice(0, 5)) {
      const rec = r as Record<string, unknown>;
      console.warn("csp-report", JSON.stringify({ directive: rec["violated-directive"] ?? rec.effectiveDirective, blocked: rec["blocked-uri"] ?? rec.blockedURL, page: rec["document-uri"] ?? rec.documentURL }).slice(0, 500));
    }
  } catch {
    /* ignore malformed reports */
  }
  return new NextResponse(null, { status: 204 });
}
