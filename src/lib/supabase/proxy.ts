import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

/** Refreshes the Supabase session cookie and redirects anonymous users away from private areas. */
export async function updateSession(request: NextRequest, requestHeaders: Headers = new Headers(request.headers)) {
  // requestHeaders carries extra headers for the page render (e.g. the CSP nonce).
  const next = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = next();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isPrivate = /^\/(account|admin)(\/|$)/.test(request.nextUrl.pathname);

  if (!url || !key) {
    if (isPrivate) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", request.nextUrl.pathname);
      return NextResponse.redirect(login);
    }
    return response;
  }

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        requestHeaders.set("cookie", request.headers.get("cookie") ?? "");
        response = next();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (isPrivate && !data?.claims) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
    return NextResponse.redirect(login);
  }
  // Private pages must never be stored by shared caches.
  if (isPrivate) response.headers.set("Cache-Control", "private, no-store");
  return response;
}
