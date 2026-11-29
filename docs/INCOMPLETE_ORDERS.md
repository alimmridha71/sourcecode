# Incomplete Orders Tracker — SourceHub-এ কীভাবে কাজ করে

রেফারেন্স: এই ফোল্ডারের `iot-v4.2.1/` (WooCommerce প্লাগইন "Incomplete Orders Tracker")।
SourceHub-এ একই আইডিয়া **নিজস্ব কোডে** বানানো হয়েছে (Next.js + Supabase)। প্লাগইনের কোড কপি করা হয়নি।

---

## ১. এটা কী?

কেউ checkout পেজে নাম / ফোন / ইমেইল লিখল কিন্তু **পেমেন্ট না করে চলে গেল**, তার তথ্য সাথে সাথে সেভ হয়।
Admin পরে **Call / WhatsApp / Email** করে অর্ডারটা শেষ করাতে পারেন। বাংলাদেশে এভাবে হারানো অনেক সেল ফেরত আসে।

## ২. পুরো প্রক্রিয়া (Flow)

```
কাস্টমার checkout-এ নাম/ফোন/ইমেইল লেখে
        │  (লেখা থামানোর ১.২ সেকেন্ড পর, অথবা ঘর ছেড়ে গেলে)
        ▼
POST /api/checkout/lead  ──►  checkout_leads টেবিলে "incomplete" হিসেবে সেভ
        │                      (প্রোডাক্ট ও দাম সার্ভার নিজেই কার্ট থেকে বের করে)
        ▼
কাস্টমার "Place order" চাপলে  ──►  lead-এর সাথে order যুক্ত হয়
        ▼
পেমেন্ট সফল হলে (orders.status = paid)
        ──►  ডাটাবেস ট্রিগার নিজে থেকে lead-কে "converted" করে
             (একই ফোন / ইমেইল / অ্যাকাউন্ট / অর্ডার মিললে)
        ▼
পেমেন্ট না করলে  ──►  Admin → Incomplete orders-এ দেখা যায়
                     + (চাইলে) N মিনিট পর n8n / Make / Zapier webhook-এ পাঠানো হয়
```

## ৩. Admin কীভাবে ব্যবহার করবেন

**Admin → Incomplete orders** (`/admin/incomplete-orders`)

| অংশ | কী করে |
|---|---|
| উপরের কার্ড | আজ / এই সপ্তাহ (শনিবার থেকে) / এই মাস: কতজন শুরু করেছে, কতজন বাকি, কতজন কিনেছে। Recovery rate %, আর কত টাকার অর্ডার বাকি পড়ে আছে |
| ট্যাব | Needs follow-up (incomplete + contacted), Incomplete, Contacted, Converted, Lost, All |
| সার্চ | নাম, ফোন বা ইমেইল দিয়ে খোঁজা |
| **Call** | এক ক্লিকে ফোন (মোবাইলে সরাসরি কল) |
| **WhatsApp** | মেসেজ আগে থেকেই লেখা থাকে (template থেকে), শুধু Send চাপবেন |
| **Email** | ইমেইল অ্যাপে মেসেজসহ খোলে |
| Mark contacted / Lost / Reopen | স্ট্যাটাস বদলানো |
| Add note | শুধু admin-রা দেখে এমন নোট + স্ট্যাটাস এডিট |
| Delete | একটা lead মুছে ফেলা (confirm চাইবে) |
| Export CSV | সব lead Excel/Google Sheets-এ খোলার মতো ফাইলে (বাংলা ঠিকঠাক দেখায়) |
| Send test lead | webhook ঠিক আছে কিনা পরীক্ষা |
| Delete old closed leads | ৯০ দিনের পুরনো converted/lost lead মুছে ফেলা |

স্ট্যাটাসের মানে:
- **incomplete**: তথ্য দিয়েছে, এখনো কেনেনি
- **contacted**: আপনি যোগাযোগ করেছেন
- **converted**: কিনেছে (পেমেন্ট হলে নিজে থেকেই হয়)
- **lost**: কিনবে না

## ৪. Settings

**Admin → Settings → Incomplete orders tracker**

| ঘর | মানে |
|---|---|
| enabled | চালু/বন্ধ |
| capture notice | checkout ফর্মের নিচে কাস্টমারকে দেখানো লেখা (তথ্য সেভ হচ্ছে, এটা জানানো ভালো) |
| whatsapp template | WhatsApp/Email মেসেজ। `{name}` `{product}` `{total}` `{link}` `{site}` বসালে আসল তথ্য বসে যায় |
| webhook url | (ঐচ্ছিক) n8n/Make/Zapier-এর **https** webhook লিংক |
| webhook delay minutes | কত মিনিট কোনো activity না থাকলে webhook-এ পাঠাবে (৫–১০০৮০, ডিফল্ট ৩০) |

ডিফল্ট মেসেজ:
> আসসালামু আলাইকুম {name}, আপনি {site}-এ {product} ({total}) অর্ডার শুরু করেছিলেন কিন্তু শেষ করেননি। কোনো সমস্যা হলে জানাবেন, আমরা সাহায্য করবো। অর্ডার শেষ করুন: {link}

## ৫. n8n দিয়ে অটোমেটিক মেসেজ (ঐচ্ছিক)

1. n8n-এ **Webhook** node বানান (POST), লিংকটা কপি করুন
2. Settings-এ `webhook url`-এ বসিয়ে Save করুন
3. Incomplete orders পেজে **Send test lead** চাপুন
4. n8n-এ এর পরে WhatsApp (যেমন WhatsApp Cloud API) / SMS / Gmail node যোগ করুন, `whatsapp_message` সরাসরি পাঠাতে পারবেন

প্রতিটা lead **একবারই** পাঠানো হয়। কাস্টমার এর মধ্যে কিনে ফেললে পাঠানো হয় না।
কখন পাঠায়: নতুন lead আসার সময়, admin পেজ খোলার সময়, আর দৈনিক maintenance cron চলার সময় (Cloudflare-এ আলাদা cron লাগে না)।

webhook-এ যা যায় (JSON):

```json
{
  "event": "checkout.incomplete",
  "lead_id": "uuid",
  "customer_name": "Rahim",
  "customer_email": "rahim@example.com",
  "customer_phone": "01712345678",
  "products": [{ "title": "ShopNest", "slug": "demo-shopnest-ecommerce", "price": 1800, "quantity": 1 }],
  "product_name": "ShopNest",
  "total": 1800,
  "currency": "BDT",
  "recovery_link": "https://sourcehub.flixbangla.workers.dev/products/demo-shopnest-ecommerce",
  "whatsapp_message": "আসসালামু আলাইকুম Rahim, ...",
  "site_name": "SourceHub",
  "site_url": "https://sourcehub.flixbangla.workers.dev",
  "started_at": "2026-11-29T10:00:00Z",
  "last_activity_at": "2026-11-29T10:02:00Z"
}
```

## ৬. প্লাগইন বনাম SourceHub

| বিষয় | WooCommerce প্লাগইন (iot-v4.2.1) | SourceHub |
|---|---|---|
| তথ্য ধরা | jQuery দিয়ে ফর্ম পড়া, ব্রাউজার থেকে প্রোডাক্টের নাম/লিংক পাঠায় | শুধু নাম/ফোন/ইমেইল পাঠায়; **প্রোডাক্ট ও দাম সার্ভার কার্ট থেকে** নেয় (ব্রাউজারকে বিশ্বাস করে না) |
| সেশন | sessionStorage key (ব্রাউজার জানে) | httpOnly cookie (JavaScript পড়তে পারে না) |
| একই মানুষ | session বা ফোন দিয়ে মেলানো | session, অথবা ২৪ ঘণ্টার মধ্যে একই ফোন হলে একটাই lead |
| Complete হওয়া | WooCommerce hook, ইমেইল/ফোন মেলানো | ডাটাবেস ট্রিগার: পেমেন্ট **ভেরিফাই হয়ে paid হলে** তবেই converted (ফোন +880/01 দুই ফরম্যাটই মেলে) |
| স্ট্যাটাস | incomplete / complete | incomplete / contacted / converted / lost + নোট |
| Webhook | WP cron, n8n | একবারই পাঠানো (claim করে), শুধু public https লিংক (localhost/IP ব্লক) |
| নিরাপত্তা | — | Row Level Security: শুধু admin দেখে; rate limit; same-origin চেক; CSV formula-injection রক্ষা; সব admin কাজ audit log-এ |
| ডিলিট | একটা একটা | একটা + ৯০ দিনের পুরনো closed lead একসাথে |

## ৭. কোড কোথায় (sourcehub/)

| ফাইল | কাজ |
|---|---|
| `supabase/migrations/20261129000007_checkout_leads.sql` | টেবিল, RLS, `phone_key()`, paid হলে converted করার ট্রিগার |
| `src/app/api/checkout/lead/route.ts` | checkout থেকে তথ্য সেভ করার API |
| `src/components/checkout/checkout-form.tsx` | `useLeadCapture`: লেখার সময় debounce করে পাঠায় |
| `src/lib/commerce/leads.ts` | ফোন নরমালাইজ, WhatsApp লিংক, template, stats, CSV, webhook URL চেক |
| `src/lib/commerce/leads-server.ts` | cookie, order-এর সাথে যুক্ত করা, webhook পাঠানো |
| `src/app/admin/incomplete-orders/page.tsx` | Admin পেজ |
| `src/app/admin/incomplete-orders/export/route.ts` | CSV export |
| `src/actions/admin/leads.ts` | স্ট্যাটাস, নোট, ডিলিট, পুরনো মুছা, টেস্ট webhook |
| `tests/unit/leads.test.ts`, `tests/db/rls.test.ts` | টেস্ট |

## ৮. প্রাইভেসি

- checkout ফর্মের নিচে কাস্টমারকে জানানো হয় যে তথ্য সেভ হচ্ছে (capture notice, Settings থেকে বদলানো যায়)
- শুধু admin-রা lead দেখতে পারে
- পুরনো lead মুছে ফেলার বাটন আছে, দরকারের বেশি সময় তথ্য রাখবেন না
