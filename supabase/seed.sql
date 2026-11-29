-- SourceHub demo seed data. Every product here is clearly marked DEMO.
-- No customers, orders, or payments are seeded: sales counts start at zero.

-- Categories ---------------------------------------------------------------------
insert into public.categories (name, name_bn, slug, description, icon, sort_order, is_featured) values
  ('Website Source Code', 'ওয়েবসাইট সোর্স কোড', 'website-source-code', 'Complete, deployable website projects.', 'globe', 1, true),
  ('E-commerce Website', 'ই-কমার্স ওয়েবসাইট', 'e-commerce-website', 'Online stores with cart, checkout and admin.', 'shopping-bag', 2, true),
  ('WordPress Themes', 'ওয়ার্ডপ্রেস থিম', 'wordpress-themes', 'Premium WordPress themes.', 'layout-template', 3, true),
  ('WordPress Plugins', 'ওয়ার্ডপ্রেস প্লাগইন', 'wordpress-plugins', 'Extend WordPress with plugins.', 'plug', 4, true),
  ('SaaS Applications', 'সাস অ্যাপ্লিকেশন', 'saas-applications', 'Subscription-ready SaaS starters.', 'cloud', 5, true),
  ('Laravel Projects', 'লারাভেল প্রজেক্ট', 'laravel-projects', 'Production Laravel applications.', 'server', 6, true),
  ('Next.js Templates', 'নেক্সট.জেএস টেমপ্লেট', 'nextjs-templates', 'Modern Next.js templates and starters.', 'triangle', 7, true),
  ('React Applications', 'রিঅ্যাক্ট অ্যাপ্লিকেশন', 'react-applications', 'React single-page applications.', 'atom', 8, true),
  ('HTML Templates', 'এইচটিএমএল টেমপ্লেট', 'html-templates', 'Static HTML/CSS templates.', 'code', 9, false),
  ('PHP Scripts', 'পিএইচপি স্ক্রিপ্ট', 'php-scripts', 'Ready-to-run PHP scripts.', 'file-code', 10, false),
  ('Mobile Applications', 'মোবাইল অ্যাপ', 'mobile-applications', 'Flutter and React Native apps.', 'smartphone', 11, false),
  ('AI Tools', 'এআই টুলস', 'ai-tools', 'AI-powered tools and integrations.', 'sparkles', 12, false),
  ('Automation Workflows', 'অটোমেশন ওয়ার্কফ্লো', 'automation-workflows', 'n8n, Zapier and Make workflows.', 'workflow', 13, false),
  ('UI Kits', 'ইউআই কিট', 'ui-kits', 'Design systems and UI kits.', 'palette', 14, false),
  ('Software & Utilities', 'সফটওয়্যার ও ইউটিলিটি', 'software-utilities', 'Desktop software and utilities.', 'wrench', 15, false),
  ('Educational Resources', 'শিক্ষামূলক রিসোর্স', 'educational-resources', 'Courses, e-books and guides.', 'graduation-cap', 16, false),
  ('Other Digital Products', 'অন্যান্য ডিজিটাল পণ্য', 'other-digital-products', 'Everything else digital.', 'package', 17, false);

-- Tags ---------------------------------------------------------------------------
insert into public.tags (name, slug) values
  ('Responsive', 'responsive'), ('Admin Panel', 'admin-panel'), ('Payment Gateway', 'payment-gateway'),
  ('Multi-vendor', 'multi-vendor'), ('Dark Mode', 'dark-mode'), ('SEO Ready', 'seo-ready'), ('API', 'api');

-- Products (all DEMO) -------------------------------------------------------------
with c as (select id, slug from public.categories)
insert into public.products (slug, title, short_description, description, category_id, product_type, tech_stack,
  framework_info, features, requirements, installation_guide, included_files, demo_url, video_url, thumbnail_url,
  regular_price, sale_price, license_info, support_duration_months, current_version, status, is_featured, is_trending,
  is_demo, membership_eligible, download_limit, faq, published_at)
select v.slug, v.title, v.short, v.descr, (select id from c where c.slug = v.cat), v.ptype, v.tech, v.fw, v.features,
  v.req, v.install, v.files, v.demo, null, '/demo/' || v.slug || '.jpg', v.reg, v.sale,
  'Regular license: use in one end product for yourself or one client. Resale of the source code is not permitted.',
  v.support, v.ver, 'published', v.featured, v.trending, true, v.member, v.dlimit,
  jsonb_build_array(jsonb_build_object('q', 'Is this a demo listing?', 'a', 'Yes. This is DEMO catalogue content for testing the store.')),
  now() - (v.age || ' days')::interval
from (values
  ('demo-shopnest-ecommerce', '[DEMO] ShopNest — Laravel E-commerce Platform', 'Full e-commerce store with multi-currency, coupons and an admin panel.',
   E'ShopNest is a complete online store built with Laravel and Livewire.\n\nIt ships with product variants, a coupon engine, order management and an analytics dashboard.',
   'e-commerce-website', 'source-code', array['Laravel', 'PHP', 'MySQL', 'Livewire'], 'Laravel 11, PHP 8.2+',
   array['Product variants & inventory', 'Coupon engine', 'Order & invoice management', 'SSLCommerz-ready checkout', 'Role-based admin'],
   'PHP 8.2+, MySQL 8, Composer', E'1. Upload files\n2. Run composer install\n3. Copy .env.example to .env\n4. php artisan migrate --seed',
   array['Source code', 'SQL dump', 'Documentation (PDF)'], 'https://example.com/demo/shopnest', 6500.00, 4500.00, 6, '2.3.0', true, true, true, 5, 30),
  ('demo-launchpad-saas-starter', '[DEMO] LaunchPad — Next.js SaaS Starter Kit', 'Auth, billing, teams and a dashboard so you can ship SaaS faster.',
   E'LaunchPad gives you a production-grade SaaS foundation with Next.js App Router, Supabase auth, team workspaces and Stripe billing.',
   'saas-applications', 'saas-template', array['Next.js', 'TypeScript', 'Supabase', 'Tailwind CSS'], 'Next.js 16, React 19',
   array['Email & OAuth login', 'Team workspaces', 'Subscription billing', 'Admin dashboard', 'Transactional emails'],
   'Node.js 20+, Supabase project', E'1. npm install\n2. Configure .env\n3. npm run dev',
   array['Source code', 'Database migrations', 'Setup guide'], 'https://example.com/demo/launchpad', 9800.00, 7900.00, 12, '1.4.2', true, true, true, null, 22),
  ('demo-edupress-lms-theme', '[DEMO] EduPress — WordPress LMS Theme', 'Education theme with course builder, quizzes and student dashboard.',
   E'EduPress turns WordPress into a modern learning platform with course listings, lesson pages and quizzes.',
   'wordpress-themes', 'wordpress-theme', array['WordPress', 'PHP', 'Elementor'], 'WordPress 6.5+',
   array['Course builder', 'Quiz module', 'Elementor widgets', 'WooCommerce integration', 'One-click demo import'],
   'WordPress 6.5+, PHP 8.0+', E'1. Upload theme ZIP via Appearance → Themes\n2. Activate and run demo import',
   array['Theme ZIP', 'Child theme', 'Demo content XML'], 'https://example.com/demo/edupress', 3200.00, 2400.00, 6, '3.1.0', true, false, true, null, 40),
  ('demo-seo-booster-plugin', '[DEMO] SEO Booster — WordPress Plugin', 'Schema markup, sitemaps and on-page SEO analysis in one plugin.',
   E'SEO Booster adds structured data, XML sitemaps and real-time content analysis to WordPress.',
   'wordpress-plugins', 'wordpress-plugin', array['WordPress', 'PHP', 'JavaScript'], 'WordPress 6.0+',
   array['JSON-LD schema', 'XML sitemaps', 'Content analysis', 'Redirect manager'],
   'WordPress 6.0+', E'Upload via Plugins → Add New → Upload Plugin, then activate.',
   array['Plugin ZIP', 'Documentation'], 'https://example.com/demo/seo-booster', 1500.00, null, 6, '1.9.4', false, true, true, null, 15),
  ('demo-dashly-react-admin', '[DEMO] Dashly — React Admin Dashboard', 'Clean React admin dashboard with charts, tables and dark mode.',
   E'Dashly is a React + Vite admin dashboard with 40+ pages, reusable components and chart widgets.',
   'react-applications', 'ui-template', array['React', 'Vite', 'Tailwind CSS', 'TypeScript'], 'React 19, Vite 6',
   array['40+ pages', 'Dark mode', 'Chart widgets', 'Data tables', 'Auth screens'],
   'Node.js 20+', E'npm install && npm run dev', array['Source code', 'Figma file'], 'https://example.com/demo/dashly', 2200.00, 1800.00, 6, '2.0.1', true, true, true, null, 12),
  ('demo-nextfolio-portfolio', '[DEMO] NextFolio — Next.js Portfolio Template', 'Fast, SEO-friendly portfolio and blog template.',
   E'NextFolio is a minimal portfolio with MDX blog, project showcase and contact form.',
   'nextjs-templates', 'template', array['Next.js', 'MDX', 'Tailwind CSS'], 'Next.js 16',
   array['MDX blog', 'Project showcase', 'Contact form', 'Perfect Lighthouse score'],
   'Node.js 20+', E'npm install && npm run dev', array['Source code'], 'https://example.com/demo/nextfolio', 1200.00, 900.00, 3, '1.2.0', false, false, true, null, 8),
  ('demo-restro-pos', '[DEMO] RestroPOS — Restaurant POS (PHP)', 'Point-of-sale with kitchen display, table management and reports.',
   E'RestroPOS manages orders, tables, kitchen tickets and daily sales reports for restaurants.',
   'php-scripts', 'source-code', array['PHP', 'MySQL', 'jQuery', 'Bootstrap'], 'PHP 8.1+',
   array['Table management', 'Kitchen display', 'Daily reports', 'Thermal receipt printing'],
   'PHP 8.1+, MySQL 5.7+', E'Import the SQL file, update config.php, open /install.', array['Source code', 'SQL dump', 'Installation guide'],
   'https://example.com/demo/restropos', 3500.00, 2800.00, 6, '4.0.0', false, true, true, 5, 50),
  ('demo-agency-html-template', '[DEMO] Agencia — Creative Agency HTML Template', 'Multipurpose HTML5 template for agencies and studios.',
   E'Agencia includes 12 handcrafted HTML pages with smooth animations and a working contact form.',
   'html-templates', 'template', array['HTML5', 'CSS3', 'JavaScript'], 'Bootstrap 5',
   array['12 pages', 'Smooth animations', 'Contact form', 'Retina ready'],
   'Any web server', E'Upload the files to your web server.', array['HTML files', 'SCSS sources'], 'https://example.com/demo/agencia', 800.00, 600.00, 3, '1.0.3', false, false, true, null, 60),
  ('demo-delivery-flutter-app', '[DEMO] QuickDrop — Flutter Delivery App', 'Customer, rider and admin apps for on-demand delivery.',
   E'QuickDrop ships three Flutter apps (customer, rider, admin) with a Laravel API backend.',
   'mobile-applications', 'mobile-app', array['Flutter', 'Dart', 'Laravel', 'Firebase'], 'Flutter 3.x',
   array['Live order tracking', 'Push notifications', 'Rider app', 'Admin panel'],
   'Flutter SDK 3.x, PHP 8.2+', E'See docs/INSTALL.md for app and API setup.', array['3 Flutter apps', 'Laravel API', 'Documentation'],
   'https://example.com/demo/quickdrop', 12000.00, 9500.00, 12, '2.1.0', true, false, true, null, 18),
  ('demo-ai-content-writer', '[DEMO] WriteFlow — AI Content Writer SaaS', 'AI writing assistant SaaS with credits, templates and billing.',
   E'WriteFlow is an AI copywriting SaaS with 60+ templates, a credit system and subscription plans.',
   'ai-tools', 'saas-template', array['Next.js', 'TypeScript', 'PostgreSQL'], 'Next.js 16',
   array['60+ writing templates', 'Credit system', 'Subscription billing', 'Team accounts'],
   'Node.js 20+, PostgreSQL 15+', E'npm install, configure .env, npm run build && npm start', array['Source code', 'Docs'],
   'https://example.com/demo/writeflow', 8500.00, 6900.00, 12, '1.1.0', true, true, true, null, 5),
  ('demo-n8n-lead-automation', '[DEMO] LeadPilot — n8n Lead Automation Pack', '15 ready-made n8n workflows for lead capture and follow-up.',
   E'LeadPilot is a pack of n8n workflows that capture leads, enrich them and send follow-ups automatically.',
   'automation-workflows', 'workflow', array['n8n', 'JSON'], 'n8n 1.x',
   array['15 workflows', 'CRM sync', 'Email follow-ups', 'Slack alerts'],
   'n8n 1.x', E'Import each JSON workflow into n8n and set your credentials.', array['Workflow JSON files', 'Setup guide'],
   null, 1800.00, 1400.00, 3, '1.0.0', false, false, true, null, 10),
  ('demo-nova-ui-kit', '[DEMO] Nova — Figma & Tailwind UI Kit', '500+ components in Figma with matching Tailwind code.',
   E'Nova is a design system with 500+ Figma components and matching Tailwind CSS snippets.',
   'ui-kits', 'ui-kit', array['Figma', 'Tailwind CSS', 'HTML'], 'Figma, Tailwind 4',
   array['500+ components', 'Light & dark themes', 'Auto layout', 'Tailwind snippets'],
   'Figma account', E'Open the .fig file in Figma; copy Tailwind snippets as needed.', array['Figma file', 'HTML/Tailwind snippets'],
   'https://example.com/demo/nova', 2500.00, 1900.00, 6, '2.2.0', false, true, true, null, 25)
) as v(slug, title, short, descr, cat, ptype, tech, fw, features, req, install, files, demo, reg, sale, support, ver, featured, trending, member, dlimit, age);

-- Store pricing: every product $20 → $18 (10% off) = ৳2,440 → ৳2,196 at ৳122 per $1.
update public.products set regular_price = 2440, sale_price = 2196;

insert into public.product_versions (product_id, version, changelog, is_current)
select id, current_version, 'Initial DEMO release.', true from public.products;

insert into public.product_images (product_id, url, alt, sort_order)
select id, '/demo/' || slug || '.jpg', title || ' — desktop screenshot', 0 from public.products
union all
select id, '/demo/' || slug || '-mobile.jpg', title || ' — mobile screenshot', 1 from public.products;

insert into public.product_tags (product_id, tag_id)
select p.id, t.id from public.products p cross join public.tags t
where (t.slug = 'responsive') or (t.slug = 'admin-panel' and p.product_type in ('source-code', 'saas-template'));

-- Membership plans ----------------------------------------------------------------
insert into public.membership_plans (name, slug, description, interval, duration_days, price, sale_price, store_discount_percent,
  benefits, all_eligible_products, daily_download_limit, total_download_limit, is_popular, sort_order) values
  ('Monthly Membership', 'monthly', 'Try the membership for a month.', 'monthly', 30, 999, null, 10,
   array['Access to membership-eligible products', '10 downloads per day', '10% off all other products', 'Email support'],
   true, 10, null, false, 1),
  ('Yearly Membership', 'yearly', 'Best value for active developers.', 'yearly', 365, 7999, 5999, 20,
   array['Access to membership-eligible products', '25 downloads per day', '20% off all other products', 'Priority support'],
   true, 25, null, true, 2),
  ('Lifetime Membership', 'lifetime', 'Pay once, keep access permanently.', 'lifetime', null, 19999, 14999, 30,
   array['Lifetime access to membership-eligible products', '50 downloads per day', '30% off all other products', 'Priority support', 'Early access to new releases'],
   true, 50, null, false, 3);

-- Reviews (DEMO; not attached to real customers) ---------------------------------------
insert into public.reviews (product_id, reviewer_name, rating, title, body, status, is_demo)
select p.id, v.name, v.rating, v.title, v.body, 'approved', true
from (values
  ('demo-shopnest-ecommerce', 'Demo Reviewer A', 5, 'Clean code', 'DEMO REVIEW: Well-structured code and clear documentation.'),
  ('demo-launchpad-saas-starter', 'Demo Reviewer B', 5, 'Saved weeks', 'DEMO REVIEW: Auth and billing worked after following the setup guide.'),
  ('demo-edupress-lms-theme', 'Demo Reviewer C', 4, 'Nice theme', 'DEMO REVIEW: Demo import was simple; the course builder is flexible.'),
  ('demo-dashly-react-admin', 'Demo Reviewer D', 5, 'Beautiful UI', 'DEMO REVIEW: Components are consistent and easy to customise.'),
  ('demo-restro-pos', 'Demo Reviewer E', 4, 'Works well', 'DEMO REVIEW: Installation took ten minutes; reports are useful.')
) as v(slug, name, rating, title, body)
join public.products p on p.slug = v.slug;

-- FAQs -----------------------------------------------------------------------------------
insert into public.faqs (question, answer, sort_order) values
  ('How do I receive my files after purchase?', 'As soon as your payment is verified, the product appears under My Downloads in your account. Downloads use secure, short-lived links.', 1),
  ('Which payment methods do you accept?', 'We support SSLCommerz (cards, mobile banking), bKash and Stripe for international cards, depending on what the store has enabled.', 2),
  ('Do I get updates?', 'Yes. When a new version is published you can download it from My Downloads during your support period.', 3),
  ('What does the membership include?', 'Members can download membership-eligible products within their plan limits and receive a discount on other products.', 4),
  ('Can I get a refund?', 'Because digital products can be copied, refunds are handled case by case under our Refund Policy — for example when a file is broken and we cannot fix it.', 5);

-- Homepage content ------------------------------------------------------------------------------
insert into public.homepage_sections (key, type, title, subtitle, content, sort_order) values
  ('announcement', 'announcement', null, null, '{"text": "This store is running with DEMO products. Real payments require configured gateways.", "link": "/membership", "link_label": "See membership"}', 0),
  ('hero', 'hero', 'Premium source code, ready to launch', 'Website scripts, SaaS starters, WordPress themes and more — verified, documented and instantly downloadable.', '{"primary_cta": {"label": "Browse products", "href": "/products"}, "secondary_cta": {"label": "Join membership", "href": "/membership"}, "stats": [{"label": "Secure downloads", "value": "Signed links"}, {"label": "Local payments", "value": "bKash · SSLCommerz"}, {"label": "Support", "value": "Ticket system"}]}', 1),
  ('featured_categories', 'categories', 'Browse by category', 'Find the right starting point for your next project.', '{}', 2),
  ('trending', 'products', 'Trending now', 'What developers are looking at this week.', '{"filter": "trending", "limit": 8}', 3),
  ('best_selling', 'products', 'Best sellers', 'Our most purchased products.', '{"filter": "best_selling", "limit": 8}', 4),
  ('latest', 'products', 'Latest products', 'Fresh additions to the catalogue.', '{"filter": "latest", "limit": 8}', 5),
  ('website_templates', 'products', 'Premium website templates', null, '{"filter": "category", "categories": ["website-source-code", "html-templates", "nextjs-templates"], "limit": 4}', 6),
  ('wordpress', 'products', 'WordPress themes & plugins', null, '{"filter": "category", "categories": ["wordpress-themes", "wordpress-plugins"], "limit": 4}', 7),
  ('saas', 'products', 'SaaS source codes', null, '{"filter": "category", "categories": ["saas-applications", "ai-tools"], "limit": 4}', 8),
  ('membership_offer', 'membership', 'One membership, hundreds of downloads', 'Get access to membership-eligible products and discounts on everything else.', '{"cta": {"label": "View plans", "href": "/membership"}}', 9),
  ('why_choose_us', 'features', 'Why developers choose us', null, '{"items": [{"icon": "shield-check", "title": "Verified products", "text": "Every product is reviewed before it is listed."}, {"icon": "lock", "title": "Secure downloads", "text": "Private storage and expiring download links."}, {"icon": "refresh-cw", "title": "Free updates", "text": "Download new versions during your support period."}, {"icon": "headphones", "title": "Real support", "text": "Open a ticket and talk to a human."}]}', 10),
  ('reviews', 'reviews', 'What customers say', null, '{"limit": 6}', 11),
  ('faq', 'faq', 'Frequently asked questions', null, '{}', 12),
  ('newsletter', 'newsletter', 'Get new releases in your inbox', 'No spam. Unsubscribe any time.', '{}', 13);

-- CMS pages ---------------------------------------------------------------------------------------------
insert into public.pages (slug, title, content) values
  ('about', 'About Us', E'SourceHub is a marketplace for premium source code and digital development resources.\n\nWe review every product, store files privately and deliver them through secure, expiring links.'),
  ('contact', 'Contact Us', E'Email: support@example.com\nPhone: +880 1XXX-XXXXXX\n\nFor order issues, please open a support ticket from your account.'),
  ('terms', 'Terms & Conditions', E'By purchasing from this store you agree to the license attached to each product. Source code may not be resold or redistributed.'),
  ('privacy', 'Privacy Policy', E'We store only the information needed to process orders and provide downloads. Payment details are handled by our payment providers.'),
  ('refund-policy', 'Refund Policy', E'Digital products are non-refundable once downloaded, except where the product is materially broken and we cannot resolve the issue within 7 days.'),
  ('download-policy', 'Download Policy', E'Downloads are available from your account. Links expire after a few minutes and download limits may apply per product or membership plan.');

-- Settings -------------------------------------------------------------------------------------------
insert into public.site_settings (key, value, is_public) values
  ('brand', '{"name": "SourceHub", "tagline": "Premium Source Code Marketplace", "logo_url": null, "primary_color": "#7915DF", "accent_color": "#E03AC4"}', true),
  ('contact', '{"email": "support@example.com", "phone": "+880 1XXX-XXXXXX", "whatsapp": "8801XXXXXXXXX", "address": "Dhaka, Bangladesh"}', true),
  ('social', '{"facebook": "https://facebook.com", "youtube": "https://youtube.com", "github": "https://github.com", "linkedin": null}', true),
  ('currency', '{"default": "BDT", "usd_rate": 122}', true),
  ('tax', '{"enabled": false, "rate_percent": 0, "label": "VAT", "inclusive": false}', true),
  ('checkout', '{"guest_checkout_enabled": true}', true),
  ('payments', '{"sslcommerz": true, "bkash": true, "stripe": true, "nagad": false}', true),
  ('seo', '{"title": "SourceHub — Premium Source Code Marketplace", "description": "Buy and download premium website source code, SaaS templates, WordPress themes and plugins.", "og_image": null}', true),
  ('maintenance', '{"enabled": false, "message": "We are performing scheduled maintenance. Please check back soon."}', true),
  ('footer', '{"about": "Premium source code and digital products for developers and businesses in Bangladesh and worldwide.", "copyright": "All rights reserved."}', true),
  ('security', '{"download_url_ttl_seconds": 300, "downloads_per_hour": 30}', false),
  ('membership', '{"allow_plan_change": true}', true);
