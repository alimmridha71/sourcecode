import { NextResponse, type NextRequest } from "next/server";
import { searchSuggestions } from "@/lib/data/catalog";
import { rateLimit } from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  if (!isSupabaseConfigured()) return NextResponse.json({ items: [] });
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "anon";
  if (!(await rateLimit("search", ip))) return NextResponse.json({ items: [] }, { status: 429 });
  const items = await searchSuggestions(q);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
}
