import type { MetadataRoute } from "next";
import { allowIndexing, appUrl } from "@/lib/env";

const PRIVATE_PATHS = ["/admin", "/account", "/api", "/cart", "/checkout", "/login", "/register", "/reset-password"];

export default function robots(): MetadataRoute.Robots {
  // Staging / previews: keep search engines out entirely.
  if (!allowIndexing()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "GPTBot", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "OAI-SearchBot", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "PerplexityBot", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "ClaudeBot", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "Google-Extended", allow: "/", disallow: PRIVATE_PATHS },
    ],
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
