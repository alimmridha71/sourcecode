// Generates original SVG thumbnails for the DEMO seed products (public/demo/<slug>.svg).
import { mkdirSync, writeFileSync } from "node:fs";
const items = [
  ["demo-shopnest-ecommerce", "ShopNest", "Laravel E-commerce", "#7915DF", "#E03AC4"],
  ["demo-launchpad-saas-starter", "LaunchPad", "Next.js SaaS Starter", "#4F46E5", "#7915DF"],
  ["demo-edupress-lms-theme", "EduPress", "WordPress LMS Theme", "#0E7490", "#7915DF"],
  ["demo-seo-booster-plugin", "SEO Booster", "WordPress Plugin", "#15803D", "#0E7490"],
  ["demo-dashly-react-admin", "Dashly", "React Admin Dashboard", "#1D4ED8", "#E03AC4"],
  ["demo-nextfolio-portfolio", "NextFolio", "Next.js Portfolio", "#111827", "#7915DF"],
  ["demo-restro-pos", "RestroPOS", "Restaurant POS (PHP)", "#B45309", "#DC2626"],
  ["demo-agency-html-template", "Agencia", "Creative Agency HTML", "#BE185D", "#7C3AED"],
  ["demo-delivery-flutter-app", "QuickDrop", "Flutter Delivery App", "#0369A1", "#22C55E"],
  ["demo-ai-content-writer", "WriteFlow", "AI Content Writer SaaS", "#6D28D9", "#DB2777"],
  ["demo-n8n-lead-automation", "LeadPilot", "n8n Automation Pack", "#EA580C", "#7915DF"],
  ["demo-nova-ui-kit", "Nova UI", "Figma & Tailwind UI Kit", "#0F766E", "#6366F1"],
];
mkdirSync("public/demo", { recursive: true });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
for (const [slug, rawName, rawSub, a, b] of items) {
  const name = esc(rawName);
  const sub = esc(rawSub);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1140" viewBox="0 0 1200 1140">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="1200" height="1140" fill="url(#g)"/>
<g fill="#fff" opacity=".12"><circle cx="1050" cy="120" r="260"/><circle cx="120" cy="1040" r="220"/></g>
<rect x="120" y="300" width="960" height="600" rx="28" fill="#fff" opacity=".96"/>
<rect x="120" y="300" width="960" height="64" rx="28" fill="#F3F0FA"/>
<g fill="${a}"><circle cx="170" cy="332" r="10"/><circle cx="204" cy="332" r="10" opacity=".6"/><circle cx="238" cy="332" r="10" opacity=".35"/></g>
<rect x="180" y="420" width="420" height="34" rx="8" fill="#25212C" opacity=".85"/>
<rect x="180" y="476" width="560" height="18" rx="6" fill="#767676" opacity=".35"/>
<rect x="180" y="508" width="480" height="18" rx="6" fill="#767676" opacity=".25"/>
<rect x="180" y="580" width="250" height="250" rx="16" fill="${a}" opacity=".15"/>
<rect x="460" y="580" width="250" height="250" rx="16" fill="${b}" opacity=".15"/>
<rect x="740" y="580" width="280" height="250" rx="16" fill="${a}" opacity=".08"/>
<rect x="800" y="410" width="220" height="60" rx="12" fill="url(#g)"/>
<text x="120" y="190" font-family="Inter,Arial,sans-serif" font-size="92" font-weight="800" fill="#fff">${name}</text>
<text x="124" y="250" font-family="Inter,Arial,sans-serif" font-size="40" fill="#fff" opacity=".9">${sub}</text>
<rect x="900" y="980" width="180" height="64" rx="12" fill="#25212C" opacity=".85"/>
<text x="990" y="1023" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="700" fill="#fff">DEMO</text>
</svg>`;
  writeFileSync(`public/demo/${slug}.svg`, svg);
}
console.log(`Wrote ${items.length} demo thumbnails`);
