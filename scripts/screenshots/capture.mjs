// Renders scripts/screenshots/pages.mjs in Chromium and saves product images:
//   public/demo/<slug>.jpg         1200×1140 desktop screenshot (card + main image)
//   public/demo/<slug>-mobile.jpg  mobile-width screenshot (gallery)
// Usage: npm run demo:screenshots
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { pages } from "./pages.mjs";

mkdirSync("public/demo", { recursive: true });
const browser = await chromium.launch();
try {
  const desktop = await browser.newPage({ viewport: { width: 1200, height: 1140 }, deviceScaleFactor: 1 });
  const mobile = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  for (const [slug, html] of Object.entries(pages)) {
    const doc = html();
    await desktop.setContent(doc, { waitUntil: "networkidle" });
    await desktop.screenshot({ path: `public/demo/${slug}.jpg`, type: "jpeg", quality: 82 });
    await mobile.setContent(doc, { waitUntil: "networkidle" });
    await mobile.screenshot({ path: `public/demo/${slug}-mobile.jpg`, type: "jpeg", quality: 78 });
    console.log("captured", slug);
  }
} finally {
  await browser.close();
}
