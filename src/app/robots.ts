import type { MetadataRoute } from "next";
import { allowIndexing, appUrl } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  // Staging / previews: keep search engines out entirely.
  if (!allowIndexing()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api", "/cart", "/checkout", "/login", "/register", "/reset-password"] }],
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
