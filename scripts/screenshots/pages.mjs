// Realistic, original UI mock pages for the 12 DEMO products. Each returns a full
// HTML document that scripts/screenshots/capture.mjs renders in Chromium.
// Images use only CSS shapes/gradients and inline SVG — no third-party artwork.

const base = (accent, body, extraCss = "", font = "Inter") => `<!doctype html><html><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=${font.replace(/ /g, "+")}:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:'${font}',system-ui,sans-serif;color:#1d1b22;background:#fff;-webkit-font-smoothing:antialiased}
:root{--a:${accent}}a{color:inherit;text-decoration:none}.row{display:flex;align-items:center}.btn{display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border-radius:10px;font-weight:600;font-size:15px}
.btn-a{background:var(--a);color:#fff}.btn-o{border:1.5px solid #e4e1ea;color:#1d1b22}.muted{color:#6f6b78}.card{background:#fff;border:1px solid #eceaf1;border-radius:14px}
.ph{border-radius:10px}.dot{width:10px;height:10px;border-radius:50%}
${extraCss}</style></head><body>${body}</body></html>`;

const img = (g, h, r = 12, extra = "") => `<div class="ph" style="height:${h}px;border-radius:${r}px;background:${g};${extra}"></div>`;
const grads = [
  "linear-gradient(135deg,#ffd6e0,#ffb4c6)",
  "linear-gradient(135deg,#d7ecff,#a9d3ff)",
  "linear-gradient(135deg,#e2f7e1,#b9e8b6)",
  "linear-gradient(135deg,#fff0cc,#ffd98a)",
  "linear-gradient(135deg,#eadcff,#cdb4ff)",
  "linear-gradient(135deg,#d9f5f4,#a7e3e0)",
  "linear-gradient(135deg,#ffe3d1,#ffc39e)",
  "linear-gradient(135deg,#e7e9ee,#cfd3dc)",
];
// Simple product "objects" drawn with CSS so shop cards look like real items.
const obj = (i) =>
  [
    `<div style="width:56%;height:62%;margin:auto;border-radius:18px 18px 26px 26px;background:#fff;box-shadow:0 18px 30px rgba(0,0,0,.12)"></div>`,
    `<div style="width:48%;aspect-ratio:1;margin:auto;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#8fb8ff);box-shadow:0 18px 30px rgba(0,0,0,.12)"></div>`,
    `<div style="width:62%;height:40%;margin:auto;border-radius:12px;background:#24303f;box-shadow:0 18px 30px rgba(0,0,0,.18);border:6px solid #3a4658"></div>`,
    `<div style="width:30%;height:70%;margin:auto;border-radius:14px;background:linear-gradient(#fff,#f3e2b8);box-shadow:0 18px 30px rgba(0,0,0,.12)"></div>`,
  ][i % 4];

const nav = (logo, links, cta, accent) => `<header class="row" style="justify-content:space-between;padding:22px 56px;border-bottom:1px solid #f0eef4">
<div class="row" style="gap:10px;font-weight:800;font-size:22px"><span style="width:32px;height:32px;border-radius:9px;background:${accent};display:inline-block"></span>${logo}</div>
<nav class="row" style="gap:30px;font-size:15px;font-weight:500;color:#45414d">${links.map((l) => `<span>${l}</span>`).join("")}</nav>
<div class="row" style="gap:12px">${cta}</div></header>`;

// ---------------------------------------------------------------------------
export const pages = {
  "demo-shopnest-ecommerce": () =>
    base(
      "#ef4f6f",
      `<div style="background:#1d1b22;color:#fff;text-align:center;font-size:13px;padding:9px">Free delivery on orders over ৳1,500 · Cash on delivery available</div>
${nav("ShopNest", ["Home", "Shop", "Categories", "Deals", "Contact"], `<span class="btn btn-o" style="padding:10px 14px">🔍</span><span class="btn btn-o" style="padding:10px 14px">🛒 3</span><span class="btn btn-a">Sign in</span>`, "#ef4f6f")}
<section style="display:grid;grid-template-columns:1.1fr 1fr;gap:40px;padding:48px 56px;background:linear-gradient(120deg,#fff4f6,#fff)">
<div style="align-self:center"><span style="color:#ef4f6f;font-weight:700;font-size:14px;letter-spacing:1px">NEW SEASON · UP TO 40% OFF</span>
<h1 style="font-size:54px;line-height:1.05;margin:14px 0 16px;letter-spacing:-1.5px">Everyday essentials,<br>delivered fast.</h1>
<p class="muted" style="font-size:18px;max-width:440px">Shop thousands of products with secure checkout, coupons and order tracking.</p>
<div class="row" style="gap:12px;margin-top:26px"><span class="btn btn-a">Shop now →</span><span class="btn btn-o">View deals</span></div></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">${[0, 1, 2, 3].map((i) => `<div style="height:170px;border-radius:18px;background:${grads[i]};display:flex">${obj(i)}</div>`).join("")}</div></section>
<section style="padding:30px 56px"><div class="row" style="justify-content:space-between;margin-bottom:18px"><h2 style="font-size:26px">Best sellers</h2><span style="color:#ef4f6f;font-weight:600">View all →</span></div>
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:18px">${["Ceramic Mug", "Wireless Speaker", "Smart Watch", "Glass Bottle"].map((n, i) => `<div class="card" style="padding:12px"><div style="height:170px;border-radius:12px;background:${grads[i + 2]};display:flex">${obj(i)}</div><p style="margin-top:12px;font-weight:600">${n}</p><div class="row" style="justify-content:space-between;margin-top:6px"><b>৳${[450, 2900, 5400, 690][i]}</b><span style="color:#f5a623">★★★★★</span></div></div>`).join("")}</div></section>`,
    ),

  "demo-launchpad-saas-starter": () =>
    base(
      "#5b4cf0",
      `${nav("LaunchPad", ["Product", "Pricing", "Docs", "Blog", "Changelog"], `<span class="muted" style="font-weight:600">Log in</span><span class="btn btn-a">Start free</span>`, "#5b4cf0")}
<section style="text-align:center;padding:60px 80px 30px;background:radial-gradient(ellipse at top,#ecebff,#fff 60%)">
<span style="display:inline-block;padding:6px 14px;border-radius:99px;background:#ecebff;color:#5b4cf0;font-weight:600;font-size:13px">✨ v1.4 — Team workspaces are here</span>
<h1 style="font-size:58px;letter-spacing:-2px;line-height:1.05;margin:20px auto 16px;max-width:820px">Ship your SaaS in days, not months</h1>
<p class="muted" style="font-size:19px;max-width:620px;margin:auto">Auth, billing, teams and an admin dashboard — production-ready with Next.js and Supabase.</p>
<div class="row" style="gap:12px;justify-content:center;margin-top:28px"><span class="btn btn-a">Get started →</span><span class="btn btn-o">Live demo</span></div></section>
<div style="margin:10px 70px 0;border-radius:16px 16px 0 0;border:1px solid #e6e4f2;box-shadow:0 30px 60px rgba(60,50,160,.15);overflow:hidden">
<div class="row" style="gap:7px;padding:12px 16px;background:#f6f5fb;border-bottom:1px solid #ecebf5"><span class="dot" style="background:#ff6058"></span><span class="dot" style="background:#ffbd2e"></span><span class="dot" style="background:#28ca42"></span></div>
<div style="display:grid;grid-template-columns:200px 1fr;min-height:420px"><aside style="background:#fafafe;border-right:1px solid #eee;padding:20px;font-size:14px;line-height:2.4;color:#55516a">● Dashboard<br>● Projects<br>● Team<br>● Billing<br>● Settings</aside>
<div style="padding:24px"><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">${[["MRR", "$12,480"], ["Active users", "3,214"], ["Churn", "1.8%"]].map(([k, v]) => `<div class="card" style="padding:16px"><p class="muted" style="font-size:13px">${k}</p><p style="font-size:26px;font-weight:700;margin-top:4px">${v}</p></div>`).join("")}</div>
<div class="card" style="margin-top:14px;padding:18px;height:200px;display:flex;align-items:flex-end;gap:10px">${[40, 55, 48, 70, 62, 85, 78, 92, 88, 100, 96, 110].map((h) => `<div style="flex:1;height:${h * 1.4}px;border-radius:6px 6px 0 0;background:linear-gradient(#7b6ff5,#5b4cf0)"></div>`).join("")}</div></div></div></div>`,
    ),

  "demo-edupress-lms-theme": () =>
    base(
      "#0e8f86",
      `${nav("EduPress", ["Courses", "Instructors", "Events", "Blog", "Contact"], `<span class="btn btn-a">Join for free</span>`, "#0e8f86")}
<section style="display:grid;grid-template-columns:1fr 1fr;gap:40px;padding:50px 56px;background:#f2fbfa">
<div style="align-self:center"><h1 style="font-size:52px;line-height:1.08;letter-spacing:-1px">Learn new skills<br>online with <span style="color:#0e8f86">top educators</span></h1>
<p class="muted" style="font-size:18px;margin:16px 0 24px">2,000+ courses, quizzes and certificates — all inside WordPress.</p>
<div class="row card" style="padding:8px;gap:8px;max-width:480px"><span class="muted" style="flex:1;padding-left:12px">What do you want to learn?</span><span class="btn btn-a">Search</span></div></div>
<div style="position:relative">${img("linear-gradient(160deg,#9be3dc,#0e8f86)", 330, 28)}<div class="card" style="position:absolute;left:-26px;bottom:24px;padding:14px 18px;box-shadow:0 14px 30px rgba(0,0,0,.08)"><b style="font-size:22px">12k+</b><p class="muted" style="font-size:13px">Active students</p></div></div></section>
<section style="padding:34px 56px"><h2 style="font-size:28px;margin-bottom:18px">Popular courses</h2><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px">
${["Web Development Bootcamp", "UI/UX Design Fundamentals", "Data Science with Python"].map((t, i) => `<div class="card" style="overflow:hidden">${img(grads[[5, 4, 1][i]], 150, 0)}<div style="padding:16px"><span style="font-size:12px;color:#0e8f86;font-weight:700">${["DEVELOPMENT", "DESIGN", "DATA"][i]}</span><p style="font-weight:700;font-size:17px;margin:6px 0">${t}</p><div class="row muted" style="justify-content:space-between;font-size:14px"><span>📘 ${[48, 32, 40][i]} lessons</span><b style="color:#1d1b22">৳${[3500, 2500, 4200][i]}</b></div></div></div>`).join("")}</div></section>`,
    ),

  "demo-seo-booster-plugin": () =>
    base(
      "#2271b1",
      `<div style="display:grid;grid-template-columns:200px 1fr;min-height:1140px">
<aside style="background:#1d2327;color:#c3c4c7;font-size:14px;padding-top:12px">${["Dashboard", "Posts", "Media", "Pages", "Comments", "SEO Booster", "Appearance", "Plugins", "Users", "Settings"].map((m) => `<div style="padding:10px 14px;${m === "SEO Booster" ? "background:#2271b1;color:#fff;font-weight:600" : ""}">${m}</div>`).join("")}</aside>
<main style="background:#f0f0f1;padding:28px 30px"><h1 style="font-size:26px;font-weight:600;margin-bottom:6px">SEO Booster — Site health</h1><p class="muted" style="margin-bottom:20px">Last scan: 2 minutes ago · 128 pages analysed</p>
<div style="display:grid;grid-template-columns:260px 1fr;gap:20px">
<div style="background:#fff;border:1px solid #dcdcde;padding:24px;text-align:center"><div style="width:170px;height:170px;margin:auto;border-radius:50%;background:conic-gradient(#00a32a 0 86%,#e5e5e5 86% 100%);display:grid;place-items:center"><div style="width:130px;height:130px;border-radius:50%;background:#fff;display:grid;place-items:center;font-size:40px;font-weight:700">86</div></div><p style="margin-top:14px;font-weight:600">Good SEO score</p></div>
<div style="background:#fff;border:1px solid #dcdcde;padding:20px"><h2 style="font-size:17px;margin-bottom:12px">Checks</h2>${[["XML sitemap generated", "#00a32a", "Passed"], ["Schema markup on 124 / 128 pages", "#dba617", "4 warnings"], ["Meta descriptions present", "#00a32a", "Passed"], ["Broken internal links", "#d63638", "3 errors"], ["Image alt text", "#00a32a", "Passed"], ["Redirect chains", "#00a32a", "Passed"]].map(([t, c, s]) => `<div class="row" style="justify-content:space-between;padding:11px 0;border-top:1px solid #f0f0f1"><span class="row" style="gap:10px"><span class="dot" style="background:${c}"></span>${t}</span><span style="color:${c};font-weight:600;font-size:14px">${s}</span></div>`).join("")}</div></div>
<div style="background:#fff;border:1px solid #dcdcde;padding:20px;margin-top:20px"><h2 style="font-size:17px;margin-bottom:12px">Content analysis</h2>${["Getting started with WordPress", "10 tips for faster websites", "Our pricing explained", "Contact us"].map((t, i) => `<div class="row" style="justify-content:space-between;padding:10px 0;border-top:1px solid #f0f0f1"><span style="color:#2271b1">${t}</span><span class="row" style="gap:16px;font-size:14px"><span class="muted">Focus keyword set</span><b style="color:${["#00a32a", "#00a32a", "#dba617", "#d63638"][i]}">${[92, 88, 64, 41][i]}/100</b></span></div>`).join("")}</div></main></div>`,
      "",
      "Inter",
    ),

  "demo-dashly-react-admin": () =>
    base(
      "#3b5bfd",
      `<div style="display:grid;grid-template-columns:230px 1fr;min-height:1140px;background:#f5f7fb">
<aside style="background:#0f1530;color:#aab3d4;padding:24px 18px;font-size:15px"><div class="row" style="gap:10px;color:#fff;font-weight:800;font-size:20px;margin-bottom:28px"><span style="width:30px;height:30px;border-radius:8px;background:#3b5bfd;display:inline-block"></span>Dashly</div>${["Overview", "Analytics", "Orders", "Customers", "Products", "Messages", "Settings"].map((m, i) => `<div style="padding:11px 12px;border-radius:10px;${i === 0 ? "background:#3b5bfd;color:#fff" : ""}">${m}</div>`).join("")}</aside>
<main style="padding:26px 30px"><div class="row" style="justify-content:space-between;margin-bottom:22px"><div><h1 style="font-size:26px">Good morning, Rafi 👋</h1><p class="muted">Here's what's happening with your store today.</p></div><div class="row" style="gap:10px"><span class="btn btn-o" style="background:#fff">Last 30 days ▾</span><span class="btn btn-a">Export</span></div></div>
<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px">${[["Revenue", "$48,920", "+12.4%"], ["Orders", "1,284", "+8.1%"], ["Customers", "9,431", "+3.2%"], ["Avg. order", "$38.10", "-1.4%"]].map(([k, v, d]) => `<div class="card" style="padding:18px"><p class="muted" style="font-size:13px">${k}</p><p style="font-size:26px;font-weight:700;margin:6px 0">${v}</p><span style="font-size:13px;font-weight:600;color:${d.startsWith("-") ? "#e5484d" : "#18a058"}">${d}</span></div>`).join("")}</div>
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-top:16px"><div class="card" style="padding:20px"><b>Sales overview</b><svg viewBox="0 0 600 220" style="width:100%;margin-top:14px"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b5bfd" stop-opacity=".35"/><stop offset="1" stop-color="#3b5bfd" stop-opacity="0"/></linearGradient></defs><path d="M0 170 C60 150 90 160 140 120 S230 90 280 110 S380 60 430 70 S520 30 600 40 L600 220 L0 220Z" fill="url(#g)"/><path d="M0 170 C60 150 90 160 140 120 S230 90 280 110 S380 60 430 70 S520 30 600 40" fill="none" stroke="#3b5bfd" stroke-width="3"/></svg></div>
<div class="card" style="padding:20px"><b>Traffic source</b><div style="width:170px;height:170px;margin:20px auto 0;border-radius:50%;background:conic-gradient(#3b5bfd 0 45%,#00c2a8 45% 72%,#ffb020 72% 88%,#e5e7f0 88%)"></div></div></div>
<div class="card" style="margin-top:16px;padding:20px"><b>Recent orders</b>${["Nusrat Jahan", "Tanvir Ahmed", "Sadia Rahman", "Imran Hossain"].map((n, i) => `<div class="row" style="justify-content:space-between;padding:12px 0;border-top:1px solid #f0f2f7;font-size:14px"><span class="row" style="gap:10px"><span style="width:32px;height:32px;border-radius:50%;background:${grads[i]}"></span>${n}</span><span class="muted">#10${48 + i}</span><b>$${[129, 48, 260, 75][i]}.00</b><span style="padding:4px 10px;border-radius:99px;font-size:12px;font-weight:600;background:${["#e6f6ec", "#fff4e0", "#e6f6ec", "#eef0ff"][i]};color:${["#18a058", "#c27c00", "#18a058", "#3b5bfd"][i]}">${["Paid", "Pending", "Paid", "Shipped"][i]}</span></div>`).join("")}</div></main></div>`,
    ),

  "demo-nextfolio-portfolio": () =>
    base(
      "#111",
      `<div style="background:#0b0b0d;color:#f4f4f5;min-height:1140px">${nav("Ayesha.dev", ["Work", "About", "Blog", "Contact"], `<span class="btn" style="background:#fff;color:#111">Hire me</span>`, "#fff").replace("border-bottom:1px solid #f0eef4", "border-bottom:1px solid #222")}
<section style="padding:70px 56px 40px"><p style="color:#a1a1aa;font-size:18px">Hi, I'm Ayesha — product designer & front-end developer</p>
<h1 style="font-size:72px;line-height:1;letter-spacing:-3px;margin-top:16px;max-width:900px">I build fast, accessible<br><span style="background:linear-gradient(90deg,#a78bfa,#f472b6);-webkit-background-clip:text;color:transparent">web experiences.</span></h1></section>
<section style="display:grid;grid-template-columns:1fr 1fr;gap:22px;padding:10px 56px">${[["Fintech dashboard", "#a78bfa,#6d28d9"], ["Travel booking app", "#f472b6,#be185d"], ["E-commerce redesign", "#34d399,#047857"], ["Design system", "#fbbf24,#b45309"]].map(([t, g]) => `<div><div style="height:230px;border-radius:18px;background:linear-gradient(135deg,${g});position:relative;overflow:hidden"><div style="position:absolute;left:30px;right:30px;bottom:-20px;height:170px;border-radius:12px;background:rgba(255,255,255,.92)"></div></div><p style="margin-top:14px;font-size:19px;font-weight:600">${t}</p><p style="color:#a1a1aa;font-size:14px">Next.js · Tailwind · 2026</p></div>`).join("")}</section></div>`,
    ),

  "demo-restro-pos": () =>
    base(
      "#e8590c",
      `<div style="display:grid;grid-template-columns:1fr 380px;min-height:1140px;background:#f6f4f1">
<main style="padding:22px 26px"><div class="row" style="justify-content:space-between;margin-bottom:18px"><div class="row" style="gap:10px;font-weight:800;font-size:22px"><span style="width:32px;height:32px;border-radius:9px;background:#e8590c;display:inline-block"></span>RestroPOS</div><span class="muted">Table 7 · Dine-in · 12:42 PM</span></div>
<div class="row" style="gap:10px;margin-bottom:18px">${["All", "Burgers", "Pizza", "Rice bowls", "Drinks", "Desserts"].map((c, i) => `<span style="padding:10px 18px;border-radius:99px;font-weight:600;font-size:14px;${i === 0 ? "background:#e8590c;color:#fff" : "background:#fff;border:1px solid #eee"}">${c}</span>`).join("")}</div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">${["Beef Burger", "Chicken Pizza", "Kacchi Biryani", "Fried Rice", "Lemon Mint", "Chocolate Cake", "Club Sandwich", "Pasta Alfredo", "Cold Coffee"].map((n, i) => `<div class="card" style="padding:12px"><div style="height:120px;border-radius:12px;background:${grads[(i + 6) % 8]};display:grid;place-items:center"><div style="width:76px;height:76px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff7e6,#e8a25c);box-shadow:0 10px 20px rgba(0,0,0,.12)"></div></div><p style="font-weight:600;margin-top:10px">${n}</p><div class="row" style="justify-content:space-between"><b style="color:#e8590c">৳${[320, 650, 280, 220, 90, 180, 240, 380, 160][i]}</b><span style="width:30px;height:30px;border-radius:8px;background:#fff1e8;color:#e8590c;display:grid;place-items:center;font-weight:700">+</span></div></div>`).join("")}</div></main>
<aside style="background:#fff;border-left:1px solid #eee;padding:22px;display:flex;flex-direction:column"><h2 style="font-size:20px">Current order</h2><p class="muted" style="font-size:14px;margin-bottom:16px">Order #A-2048</p>
${[["Beef Burger", 2, 640], ["Kacchi Biryani", 1, 280], ["Lemon Mint", 3, 270], ["Chocolate Cake", 1, 180]].map(([n, q, p]) => `<div class="row" style="justify-content:space-between;padding:12px 0;border-bottom:1px dashed #eee"><span>${n} <span class="muted">× ${q}</span></span><b>৳${p}</b></div>`).join("")}
<div style="margin-top:auto"><div class="row muted" style="justify-content:space-between;padding:6px 0"><span>Subtotal</span><span>৳1,370</span></div><div class="row muted" style="justify-content:space-between;padding:6px 0"><span>VAT 5%</span><span>৳69</span></div><div class="row" style="justify-content:space-between;padding:12px 0;font-size:22px;font-weight:800"><span>Total</span><span>৳1,439</span></div>
<div class="btn btn-a" style="width:100%;justify-content:center;padding:16px;font-size:17px">Charge ৳1,439</div><div class="row" style="gap:10px;margin-top:10px"><span class="btn btn-o" style="flex:1;justify-content:center">Kitchen ticket</span><span class="btn btn-o" style="flex:1;justify-content:center">Split bill</span></div></div></aside></div>`,
    ),

  "demo-agency-html-template": () =>
    base(
      "#c026d3",
      `${nav("Agencia", ["Services", "Work", "Studio", "Journal"], `<span class="btn btn-a">Let's talk</span>`, "#c026d3")}
<section style="padding:64px 56px 30px;display:grid;grid-template-columns:1.2fr 1fr;gap:30px"><h1 style="font-size:78px;line-height:.98;letter-spacing:-3px">We design brands that <span style="font-style:italic;color:#c026d3">move</span> people.</h1>
<div style="align-self:end"><p class="muted" style="font-size:18px">An independent creative studio for branding, web and motion. 140+ projects delivered worldwide.</p><div class="row" style="gap:24px;margin-top:20px">${[["12", "Years"], ["140+", "Projects"], ["38", "Awards"]].map(([a, b]) => `<div><b style="font-size:30px">${a}</b><p class="muted">${b}</p></div>`).join("")}</div></div></section>
<section style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:16px;padding:20px 56px">${img("linear-gradient(135deg,#f0abfc,#7c3aed)", 330, 22)}${img("linear-gradient(135deg,#fde68a,#f97316)", 330, 22)}${img("linear-gradient(135deg,#a5f3fc,#0ea5e9)", 330, 22)}</section>
<section class="row" style="gap:40px;padding:26px 56px;color:#9b97a5;font-weight:800;font-size:24px;letter-spacing:1px"><span>NORTHWIND</span><span>LUMEN</span><span>ORBITAL</span><span>KAIZEN</span><span>VERTEX</span></section>`,
      "",
      "Inter",
    ),

  "demo-delivery-flutter-app": () => {
    const phone = (inner, rot = 0) => `<div style="width:290px;height:600px;border-radius:44px;background:#111;padding:12px;transform:rotate(${rot}deg);box-shadow:0 30px 60px rgba(0,0,0,.25)"><div style="width:100%;height:100%;border-radius:34px;overflow:hidden;background:#fff;position:relative">${inner}</div></div>`;
    const map = `<div style="height:330px;background:#e8f1e4;position:relative;overflow:hidden">${[...Array(7)].map((_, i) => `<div style="position:absolute;left:0;right:0;top:${i * 50 + 10}px;height:10px;background:#fff"></div><div style="position:absolute;top:0;bottom:0;left:${i * 48 + 6}px;width:9px;background:#fff"></div>`).join("")}<svg viewBox="0 0 270 330" style="position:absolute;inset:0"><path d="M40 290 L40 200 L150 200 L150 90 L230 90" stroke="#0ea5e9" stroke-width="6" fill="none" stroke-linecap="round"/></svg><div style="position:absolute;left:28px;top:280px;width:24px;height:24px;border-radius:50%;background:#0ea5e9;border:4px solid #fff"></div><div style="position:absolute;left:218px;top:76px;width:26px;height:26px;border-radius:50%;background:#22c55e;border:4px solid #fff"></div></div>`;
    return base(
      "#0ea5e9",
      `<div style="min-height:1140px;background:linear-gradient(135deg,#e0f2fe,#dcfce7);padding:56px">
<div class="row" style="gap:12px;font-weight:800;font-size:28px"><span style="width:38px;height:38px;border-radius:11px;background:#0ea5e9;display:inline-block"></span>QuickDrop</div>
<h1 style="font-size:50px;letter-spacing:-1.5px;line-height:1.05;margin:18px 0 8px">Customer, rider & admin apps<br>for on-demand delivery</h1><p class="muted" style="font-size:18px">Flutter · Laravel API · Live tracking · Push notifications</p>
<div class="row" style="gap:40px;justify-content:center;margin-top:50px">
${phone(`<div style="padding:20px"><p class="muted" style="font-size:13px">Deliver to</p><b>Gulshan 2, Dhaka ▾</b><div class="card" style="margin:14px 0;padding:12px;color:#9a97a3;font-size:14px">🔍 Search food, grocery…</div><div style="height:120px;border-radius:16px;background:linear-gradient(135deg,#0ea5e9,#22c55e);padding:16px;color:#fff"><b style="font-size:20px">50% OFF</b><p>First order</p></div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:16px">${["🍔", "🥦", "💊", "📦"].map((e) => `<div style="height:56px;border-radius:14px;background:#f1f5f9;display:grid;place-items:center;font-size:24px">${e}</div>`).join("")}</div>${["Burger Lab", "Fresh Mart"].map((n, i) => `<div class="row" style="gap:10px;margin-top:14px"><div style="width:56px;height:56px;border-radius:12px;background:${grads[i + 3]}"></div><div><b style="font-size:14px">${n}</b><p class="muted" style="font-size:12px">25–35 min · ৳30 delivery</p></div></div>`).join("")}</div>`, -6)}
${phone(`${map}<div style="padding:18px"><b style="font-size:18px">Rider is on the way</b><p class="muted" style="font-size:13px">Arriving in 8 minutes</p><div class="row" style="gap:10px;margin-top:14px"><div style="width:44px;height:44px;border-radius:50%;background:${grads[6]}"></div><div><b style="font-size:14px">Karim U.</b><p class="muted" style="font-size:12px">★ 4.9 · Honda CB150</p></div></div><div class="btn btn-a" style="width:100%;justify-content:center;margin-top:16px">Call rider</div></div>`)}
${phone(`<div style="padding:20px"><b style="font-size:18px">Today's earnings</b><p style="font-size:34px;font-weight:800;margin:8px 0">৳2,340</p><p class="muted" style="font-size:13px">14 deliveries · 6.2 h online</p><div class="row" style="gap:6px;align-items:flex-end;height:130px;margin-top:18px">${[40, 70, 55, 90, 65, 100, 80].map((h) => `<div style="flex:1;height:${h}%;border-radius:6px;background:#0ea5e9"></div>`).join("")}</div>${["#QD-881 · Banani", "#QD-882 · Gulshan 1"].map((t) => `<div class="card" style="padding:12px;margin-top:12px;font-size:14px"><b>${t}</b><p class="muted" style="font-size:12px">Pickup ready</p></div>`).join("")}</div>`, 6)}</div></div>`,
    );
  },

  "demo-ai-content-writer": () =>
    base(
      "#7c3aed",
      `<div style="display:grid;grid-template-columns:240px 1fr;min-height:1140px">
<aside style="border-right:1px solid #efedf5;padding:22px 16px;background:#fbfaff"><div class="row" style="gap:10px;font-weight:800;font-size:21px;margin-bottom:22px"><span style="width:30px;height:30px;border-radius:8px;background:linear-gradient(135deg,#7c3aed,#db2777);display:inline-block"></span>WriteFlow</div><div class="btn btn-a" style="width:100%;justify-content:center;margin-bottom:18px">+ New document</div>${["Templates", "Documents", "Brand voice", "Team", "Usage & billing"].map((m, i) => `<div style="padding:10px 12px;border-radius:10px;font-size:15px;${i === 0 ? "background:#f1ecff;color:#7c3aed;font-weight:600" : "color:#57536a"}">${m}</div>`).join("")}<div class="card" style="margin-top:24px;padding:14px;font-size:13px"><b>Credits</b><div style="height:8px;border-radius:9px;background:#eee;margin:10px 0"><div style="width:68%;height:100%;border-radius:9px;background:#7c3aed"></div></div><span class="muted">6,800 / 10,000 words</span></div></aside>
<main style="padding:26px 32px"><h1 style="font-size:26px">Blog post writer</h1><p class="muted" style="margin-bottom:18px">Generate a long-form article from a topic and keywords.</p>
<div style="display:grid;grid-template-columns:340px 1fr;gap:20px"><div class="card" style="padding:18px;font-size:14px"><b>Topic</b><div class="card" style="padding:10px;margin:8px 0 14px">How to start an online store in Bangladesh</div><b>Keywords</b><div class="row" style="gap:6px;flex-wrap:wrap;margin:8px 0 14px">${["bKash", "e-commerce", "SSLCommerz", "dropshipping"].map((k) => `<span style="padding:5px 10px;border-radius:99px;background:#f1ecff;color:#7c3aed">${k}</span>`).join("")}</div><b>Tone</b><div class="card" style="padding:10px;margin:8px 0 18px">Friendly & professional ▾</div><div class="btn btn-a" style="width:100%;justify-content:center">✨ Generate</div></div>
<div class="card" style="padding:26px;line-height:1.75"><h2 style="font-size:24px;line-height:1.3;margin-bottom:12px">How to Start an Online Store in Bangladesh: A 2026 Guide</h2><p class="muted">Starting an online store has never been easier. With local payment options like bKash and SSLCommerz, customers can pay the way they already trust…</p><h3 style="margin:16px 0 6px">1. Choose what to sell</h3><p class="muted">Begin with a focused niche. Research demand, check competitors and validate pricing before you invest in stock…</p><h3 style="margin:16px 0 6px">2. Set up payments</h3><p class="muted">Integrate a payment gateway early so you can test the full checkout flow…</p><div style="height:14px;width:40%;border-radius:6px;background:#efe9ff;margin-top:14px"></div></div></div></main></div>`,
    ),

  "demo-n8n-lead-automation": () => {
    const node = (x, y, title, sub, color) => `<div class="card" style="position:absolute;left:${x}px;top:${y}px;width:200px;padding:14px;box-shadow:0 10px 24px rgba(0,0,0,.08)"><div class="row" style="gap:10px"><span style="width:36px;height:36px;border-radius:10px;background:${color};display:inline-block"></span><div><b style="font-size:14px">${title}</b><p class="muted" style="font-size:12px">${sub}</p></div></div></div>`;
    return base(
      "#ea4b71",
      `<div style="min-height:1140px;background:#f7f7fa;background-image:radial-gradient(#d9d7e2 1.2px,transparent 1.2px);background-size:22px 22px">
<header class="row" style="justify-content:space-between;padding:18px 28px;background:#fff;border-bottom:1px solid #ececf2"><div class="row" style="gap:12px"><b style="font-size:18px">LeadPilot</b><span class="muted">/ Lead capture → CRM → Follow-up</span></div><div class="row" style="gap:12px"><span style="padding:6px 12px;border-radius:99px;background:#e6f6ec;color:#18a058;font-weight:600;font-size:13px">● Active</span><span class="btn btn-a">Execute workflow</span></div></header>
<div style="position:relative;height:720px;margin:30px">
<svg style="position:absolute;inset:0;width:100%;height:100%"><g stroke="#b8b5c6" stroke-width="2.5" fill="none"><path d="M230 120 C300 120 300 120 330 120"/><path d="M530 120 C580 120 580 60 630 60"/><path d="M530 120 C580 120 580 200 630 200"/><path d="M830 60 C880 60 880 120 930 120"/><path d="M830 200 C880 200 880 120 930 120"/><path d="M430 160 C430 300 430 300 430 330"/><path d="M630 370 C700 370 700 370 730 370"/></g></svg>
${node(30, 85, "Webhook", "New form submission", "#ff6d5a")}${node(330, 85, "Enrich lead", "Clearbit lookup", "#7c3aed")}${node(630, 25, "HubSpot", "Create contact", "#ff7a59")}${node(630, 165, "Google Sheets", "Append row", "#0f9d58")}${node(930, 85, "Slack", "#sales-leads alert", "#4a154b")}${node(330, 330, "Wait", "2 days", "#f59e0b")}${node(730, 330, "Gmail", "Send follow-up email", "#ea4335")}
</div><div class="card" style="position:absolute;right:56px;bottom:56px;width:330px;padding:16px;font-size:14px"><b>Last 7 days</b>${[["Executions", "1,284"], ["Success rate", "99.2%"], ["Leads synced", "642"]].map(([k, v]) => `<div class="row" style="justify-content:space-between;padding:8px 0;border-top:1px solid #f1f1f5"><span class="muted">${k}</span><b>${v}</b></div>`).join("")}</div></div>`,
    );
  },

  "demo-nova-ui-kit": () =>
    base(
      "#4f46e5",
      `<div style="min-height:1140px;background:#f6f7fb;padding:44px 50px"><div class="row" style="justify-content:space-between"><div class="row" style="gap:10px;font-weight:800;font-size:24px"><span style="width:34px;height:34px;border-radius:10px;background:conic-gradient(#4f46e5,#06b6d4,#a855f7,#4f46e5);display:inline-block"></span>Nova UI</div><span class="muted">500+ components · Light & dark</span></div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:30px">
<div class="card" style="padding:20px"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">BUTTONS</p><div class="row" style="gap:10px;flex-wrap:wrap"><span class="btn btn-a">Primary</span><span class="btn btn-o">Secondary</span><span class="btn" style="background:#fee2e2;color:#dc2626">Danger</span><span class="btn" style="background:#ecfdf5;color:#059669">Success</span></div></div>
<div class="card" style="padding:20px"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">INPUTS</p><div class="card" style="padding:11px 12px;color:#9a97a3;margin-bottom:10px">you@company.com</div><div class="card" style="padding:11px 12px;border-color:#4f46e5;box-shadow:0 0 0 3px #e0e7ff">Focused input</div></div>
<div class="card" style="padding:20px"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">BADGES & TOGGLES</p><div class="row" style="gap:8px;flex-wrap:wrap">${[["New", "#e0e7ff", "#4f46e5"], ["Beta", "#fae8ff", "#a21caf"], ["Live", "#dcfce7", "#15803d"], ["Draft", "#f1f5f9", "#475569"]].map(([t, b, c]) => `<span style="padding:5px 11px;border-radius:99px;background:${b};color:${c};font-weight:600;font-size:13px">${t}</span>`).join("")}</div><div class="row" style="gap:14px;margin-top:16px"><span style="width:46px;height:26px;border-radius:99px;background:#4f46e5;position:relative"><span style="position:absolute;right:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff"></span></span><span style="width:46px;height:26px;border-radius:99px;background:#d4d4dc;position:relative"><span style="position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff"></span></span></div></div>
<div class="card" style="padding:20px;grid-column:span 2"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">STAT CARDS</p><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">${[["Projects", "24", "#4f46e5"], ["Open tasks", "128", "#06b6d4"], ["Team members", "12", "#a855f7"]].map(([t, v, c], i) => `<div class="card" style="padding:16px;${i === 1 ? "border:2px solid #4f46e5" : ""}"><div class="row" style="gap:10px"><span style="width:34px;height:34px;border-radius:10px;background:${c};opacity:.9;display:inline-block"></span><b>${t}</b></div><p style="font-size:32px;font-weight:800;margin:10px 0 6px">${v}</p>${[1, 2].map(() => `<div style="height:9px;border-radius:5px;background:#eef0f6;margin:8px 0"></div>`).join("")}<div class="btn ${i === 1 ? "btn-a" : "btn-o"}" style="width:100%;justify-content:center;margin-top:8px">View</div></div>`).join("")}</div></div>
<div class="card" style="padding:20px"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">AVATARS</p><div class="row">${[0, 1, 2, 3, 4].map((i) => `<span style="width:44px;height:44px;border-radius:50%;border:3px solid #fff;margin-left:${i ? -12 : 0}px;background:${grads[i]}"></span>`).join("")}</div><p class="muted" style="font-size:12px;font-weight:600;margin:18px 0 10px">ALERT</p><div style="padding:12px;border-radius:10px;background:#eff6ff;color:#1d4ed8;font-size:14px">ℹ Your trial ends in 3 days.</div></div>
<div class="card" style="padding:20px;grid-column:span 3"><p class="muted" style="font-size:12px;font-weight:600;margin-bottom:12px">TABLE</p>${["Olivia Rhye", "Phoenix Baker", "Lana Steiner"].map((n, i) => `<div class="row" style="justify-content:space-between;padding:11px 0;border-top:1px solid #f1f1f5;font-size:14px"><span class="row" style="gap:10px"><span style="width:30px;height:30px;border-radius:50%;background:${grads[i + 3]}"></span>${n}</span><span class="muted">${["Product Designer", "Engineer", "Marketing"][i]}</span><span style="padding:4px 10px;border-radius:99px;background:#dcfce7;color:#15803d;font-size:12px;font-weight:600">Active</span></div>`).join("")}</div></div></div>`,
    ),
};
