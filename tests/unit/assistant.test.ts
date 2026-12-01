import { describe, expect, it } from "vitest";
import { detectLang, knowledgeText, localAnswer, type Knowledge } from "@/lib/assistant/local";
import { youtubeId } from "@/lib/youtube";

const kb: Knowledge = {
  brand: "SourceHub",
  products: [
    { slug: "shopnest", title: "ShopNest — Laravel E-commerce Platform", category: "E-commerce Website", categorySlug: "ecommerce-website", price: 1800, regular: 2000, tech: ["Laravel", "PHP"], short: "Full online store", membership: true },
    { slug: "dashly", title: "Dashly — React Admin Dashboard", category: "React Applications", categorySlug: "react-applications", price: 1800, regular: 2000, tech: ["React"], short: "Admin dashboard", membership: false },
    { slug: "blogify", title: "Blogify — Magazine Theme", category: "WordPress Themes", categorySlug: "wordpress-themes", price: 900, regular: 900, tech: ["WordPress", "PHP"], short: "Fast, SEO-ready magazine and blog theme", membership: true },
  ],
  faqs: [{ question: "Can I get a refund?", answer: "Refunds are handled case by case under our Refund Policy." }],
  plans: [{ name: "Lifetime Membership", slug: "lifetime", price: 14999, interval: "lifetime" }],
  payments: ["bKash (Send Money)"],
  whatsapp: "8801700000000",
  email: "support@example.com",
};

describe("catalogue assistant (no AI key)", () => {
  it("finds products by technology or category with real prices and links", () => {
    const a = localAnswer("Do you have a laravel ecommerce website?", kb);
    expect(a).toContain("/products/shopnest");
    expect(a).toContain("৳1,800");
    expect(a).not.toContain("/products/dashly");
  });
  it("answers membership questions from the plans", () => {
    expect(localAnswer("membership price?", kb)).toContain("Lifetime Membership: ৳14,999 (one-time)");
  });
  it("answers in Bangla when asked in Bangla", () => {
    expect(localAnswer("বিকাশ দিয়ে কিভাবে কিনবো?", kb)).toContain("পেমেন্ট করা যায়");
  });
  it("falls back to FAQs, then to a helpful default", () => {
    expect(localAnswer("refund", kb)).toContain("Refund Policy");
    expect(localAnswer("zzzz qqqq", kb)).toContain("/products");
  });
  it("never invents products: every link points to a real catalogue item", () => {
    for (const q of ["flutter app", "wordpress theme", "cheap website", "ai tool"]) {
      const slugs = [...localAnswer(q, kb).matchAll(/\/products\/([a-z0-9-]+)/g)].map((m) => m[1]);
      for (const slug of slugs) expect(kb.products.map((p) => p.slug)).toContain(slug);
    }
  });
  it("builds a knowledge block with every product link", () => {
    const t = knowledgeText(kb);
    expect(t).toContain("/products/shopnest");
    expect(t).toContain("/products/dashly");
    expect(t).toContain("bKash (Send Money)");
  });
});

describe("English, Bangla and Banglish", () => {
  it("detects Banglish and answers in Bangla", () => {
    expect(detectLang("ecommerce website ache?")).toBe("bn");
    expect(detectLang("dam koto?")).toBe("bn");
    expect(detectLang("Do you have a laravel website?")).toBe("en");
    const a = localAnswer("laravel ecommerce website ache?", kb);
    expect(a).toContain("/products/shopnest");
    expect(a).toContain("এই প্রোডাক্টটি আপনার জন্য");
    expect(a).toContain("আগে ৳2,000");
  });
  it("understands Bangla product words", () => {
    expect(localAnswer("ই-কমার্স ওয়েবসাইট আছে?", kb)).toContain("/products/shopnest");
    expect(localAnswer("ড্যাশবোর্ড চাই", kb)).toContain("/products/dashly");
  });
  it("Banglish intents: membership, buying, download", () => {
    expect(localAnswer("membership koto taka?", kb)).toContain("একবারই পেমেন্ট");
    expect(localAnswer("kivabe kinbo?", kb)).toContain("পেমেন্ট করা যায়");
    expect(localAnswer("download kothay pabo", kb)).toContain("/account/downloads");
  });
  it('"bangla dao" repeats the previous answer in Bangla', () => {
    const history = ["Do you have a laravel ecommerce website?"];
    const a = localAnswer("bangla dao", kb, history);
    expect(a).toContain("এই প্রোডাক্টটি আপনার জন্য");
    expect(a).toContain("/products/shopnest");
    expect(localAnswer("বাংলায় বলো", kb, ["membership price?"])).toContain("মেম্বারশিপ প্ল্যান");
  });
  it('"english please" switches back, and the chosen language sticks for short follow-ups', () => {
    expect(localAnswer("english e bolo", kb, ["membership koto?"])).toContain("Our membership plans");
    expect(localAnswer("laravel", kb, ["bangla dao"])).toContain("এই প্রোডাক্টটি আপনার জন্য");
  });
  it('"dam koto?" uses the earlier product question, or shows the price range', () => {
    expect(localAnswer("dam koto?", kb, ["laravel ecommerce ache?"])).toContain("৳1,800");
    expect(localAnswer("dam koto?", kb)).toContain("দাম ৳900 – ৳1,800");
    expect(localAnswer("price?", kb)).toContain("Our products cost ৳900 – ৳1,800");
  });
  it('"what products do you have?" shows the catalogue in every language and spelling', () => {
    for (const q of ["ki ki product ace ?", "ki ki product ache?", "ki ki ase", "kiki product asey", "product list dekhao", "source code ki ki ache?", "কি কি প্রোডাক্ট আছে?", "কি কি পণ্য আছে"]) {
      const a = localAnswer(q, kb);
      expect(a, q).toContain("মোট 3টি প্রোডাক্ট");
      expect(a, q).toMatch(/ক্যাটাগরি: .*E-commerce Website/);
      expect(a, q).toContain("/products/shopnest");
      expect(a, q).not.toContain("খুঁজে পাইনি");
    }
    for (const q of ["What products do you have?", "what do you sell", "show me your products", "products"]) {
      const a = localAnswer(q, kb);
      expect(a, q).toContain("We have 3 products");
      expect(a, q).toContain("/categories");
    }
  });
  it("the exact questions customers ask (Bangla, mixed, English)", () => {
    // Product listing
    for (const q of ["কি কি প্রোডাক্ট আছে?", "কি কি product আছে?"]) {
      const a = localAnswer(q, kb);
      expect(a, q).toContain("মোট 3টি প্রোডাক্ট আছে");
      expect(a, q).toMatch(/ক্যাটাগরি: .*WordPress Themes/);
    }
    for (const q of ["What products do you have?", "Show me available scripts."]) {
      const a = localAnswer(q, kb);
      expect(a, q).toContain("We have 3 products");
      expect(a, q).toContain("/products/blogify");
    }
    // Category search: real category name, count, products and the category link
    const wp = localAnswer("WordPress theme আছে?", kb);
    expect(wp).toContain('"WordPress Themes" ক্যাটাগরিতে 1টি প্রোডাক্ট আছে');
    expect(wp).toContain("Blogify — Magazine Theme — ৳900");
    expect(wp).toContain("Fast, SEO-ready magazine and blog theme"); // real short description
    expect(wp).toContain("/products/blogify");
    expect(wp).toContain("/categories/wordpress-themes");
    expect(wp).not.toContain("shopnest");
    expect(localAnswer("react category te ki ki ache", kb)).toContain("/categories/react-applications");
    expect(localAnswer("Do you have WordPress themes?", kb)).toContain('We have 1 product in "WordPress Themes"');
    // Product search, pricing, support
    expect(localAnswer("shopnest er dam koto?", kb)).toContain("বর্তমান দাম: ৳1,800");
    expect(localAnswer("support lagbe", kb)).toContain("wa.me/8801700000000");
  });

  describe("relevance and prices (regression)", () => {
    // A catalogue with near-misses: two Laravel products, a WordPress theme and an unrelated app.
    const rkb: Knowledge = {
      ...kb,
      products: [
        { slug: "shopnest", title: "ShopNest — Laravel E-commerce Platform", category: "E-commerce Website", categorySlug: "ecommerce-website", price: 1800, regular: 2000, tech: ["Laravel", "PHP"], short: "Full online store", membership: true },
        { slug: "schoolix", title: "Schoolix — Laravel School Management", category: "Management Systems", categorySlug: "management-systems", price: 2500, regular: 2500, tech: ["Laravel", "PHP"], short: "School ERP", membership: false },
        { slug: "blogify", title: "Blogify — Magazine Theme", category: "WordPress Themes", categorySlug: "wordpress-themes", price: 900, regular: 1200, tech: ["WordPress"], short: "Blog theme", membership: true },
        { slug: "fitpal", title: "FitPal — Flutter Fitness App", category: "Mobile Applications", categorySlug: "mobile-applications", price: 3000, regular: 3600, tech: ["Flutter"], short: "Workout tracker", membership: false },
      ],
    };
    const links = (a: string) => [...a.matchAll(/\/products\/([a-z0-9-]+)/g)].map((m) => m[1]);

    it("a specific product returns only that product (Bangla, Banglish, English)", () => {
      for (const q of ["ShopNest ache?", "shopnest দেখাও", "Tell me about ShopNest", "শপনেস্ট shopnest"]) {
        expect(links(localAnswer(q, rkb)), q).toEqual(["shopnest"]);
      }
      expect(links(localAnswer("fitpal app", rkb))).toEqual(["fitpal"]);
      expect(localAnswer("Tell me about ShopNest", rkb)).toContain("Here's the best match");
    });

    it("never shows unrelated products: only equally good matches", () => {
      // Both Laravel products match equally; the theme and the app do not appear.
      expect(links(localAnswer("laravel ache?", rkb)).sort()).toEqual(["schoolix", "shopnest"]);
      // "laravel school" → only the school system, not the store.
      expect(links(localAnswer("laravel school management system", rkb))).toEqual(["schoolix"]);
      expect(links(localAnswer("flutter fitness app ache?", rkb))).toEqual(["fitpal"]);
    });

    it("general questions still show the catalogue", () => {
      for (const q of ["কি কি Product আছে?", "ki ki product ache", "What products do you have?"]) {
        const a = localAnswer(q, rkb);
        expect(a, q).toMatch(/মোট 4টি প্রোডাক্ট|We have 4 products/);
        expect(links(a).length, q).toBe(3);
      }
    });

    it("price questions: exact product with current price, original price and discount", () => {
      const bn = localAnswer("shopnest er dam koto?", rkb);
      expect(bn).toContain("ShopNest — Laravel E-commerce Platform");
      expect(bn).toContain("বর্তমান দাম: ৳1,800");
      expect(bn).toContain("আগের দাম: ৳2,000");
      expect(bn).toContain("ছাড়: ৳200 (10%)");
      expect(links(bn)).toEqual(["shopnest"]);

      const bangla = localAnswer("Blogify এর দাম কত?", rkb);
      expect(bangla).toContain("বর্তমান দাম: ৳900");
      expect(bangla).toContain("ছাড়: ৳300 (25%)");
      expect(links(bangla)).toEqual(["blogify"]);

      const en = localAnswer("What is the price of FitPal?", rkb);
      expect(en).toContain("Current price: ৳3,000");
      expect(en).toContain("Original price: ৳3,600");
      expect(en).toContain("Discount: ৳600 (17% off)");
      expect(links(en)).toEqual(["fitpal"]);

      // No discount: says so, and shows no "original price".
      const none = localAnswer("schoolix price?", rkb);
      expect(none).toContain("Current price: ৳2,500");
      expect(none).toContain("No discount right now");
      expect(none).not.toContain("Original price");
    });

    it("price follow-up uses the product asked about before; ties show each price, nothing weaker", () => {
      const a = localAnswer("dam koto?", rkb, ["fitpal app ache?"]);
      expect(a).toContain("বর্তমান দাম: ৳3,000");
      expect(links(a)).toEqual(["fitpal"]);
      const ties = localAnswer("laravel er dam koto?", rkb);
      expect(links(ties).sort()).toEqual(["schoolix", "shopnest"]);
      expect(ties).toContain("বর্তমান দাম: ৳1,800");
      expect(ties).toContain("বর্তমান দাম: ৳2,500");
      // "dam" inside another word is not a price question.
      expect(localAnswer("amsterdam", rkb)).not.toContain("বর্তমান দাম");
    });
  });
  it('"WordPress theme" picks the themes category over plugins; the overview stays short', () => {
    const plugin = { slug: "seo-boost", title: "SEO Boost — WordPress Plugin", category: "WordPress Plugins", categorySlug: "wordpress-plugins", price: 700, regular: 700, tech: ["WordPress"], short: "SEO plugin", membership: false };
    const kb2 = { ...kb, products: [...kb.products, plugin] };
    const a = localAnswer("WordPress theme আছে?", kb2);
    expect(a).toContain('"WordPress Themes" ক্যাটাগরিতে 1টি প্রোডাক্ট আছে');
    expect(a).not.toContain("seo-boost");
    // "wordpress" alone matches two categories equally → ranked product list with both
    expect(localAnswer("wordpress", kb2)).toContain("/products/seo-boost");
    // Overview: categories on one line, at most 3 example products
    const o = localAnswer("What products do you have?", kb2);
    expect(o).toMatch(/Categories: [^\n]+/);
    expect(o.match(/\/products\/[a-z-]+/g)).toHaveLength(3);
  });
  it("an empty catalogue is stated plainly, never invented", () => {
    const empty = { ...kb, products: [] };
    expect(localAnswer("ki ki product ache?", empty)).toContain("কোনো প্রোডাক্ট নেই");
    expect(localAnswer("What products do you have?", empty)).toContain("No products are listed right now");
    expect(localAnswer("What products do you have?", empty)).toContain("/products");
    expect(localAnswer("What products do you have?", empty)).not.toMatch(/\/products\/[a-z]/);
  });
  it("generic words don't hide a specific request, and thanks is not a catalogue question", () => {
    expect(localAnswer("laravel product ace?", kb)).toContain("/products/shopnest");
    expect(localAnswer("laravel product ace?", kb)).not.toContain("/products/dashly");
    expect(localAnswer("dhonnobad", kb)).toContain("ধন্যবাদ");
    expect(localAnswer("thanks", kb)).toContain("welcome");
    expect(localAnswer("zzzz qqqq", kb)).toContain("couldn't find");
  });
  it("language request with nothing before it", () => {
    expect(localAnswer("bangla dao", kb)).toContain("বাংলায় বলছি");
    expect(localAnswer("hi", kb)).toContain("Welcome");
    expect(localAnswer("assalamu alaikum", kb, [])).toBeTruthy();
  });
});

describe("youtube links", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=10", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://evil.example/watch?v=nope", null],
  ])("%s -> %s", (url, id) => expect(youtubeId(url)).toBe(id));
});
