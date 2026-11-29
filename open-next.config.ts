import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pages here are rendered per request (they depend on session cookies), so no
// incremental cache is required. Add an R2 incremental cache later if you enable ISR.
export default defineCloudflareConfig({});
