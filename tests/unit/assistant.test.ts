import { describe, expect, it } from "vitest";
import { detectLang, knowledgeText, localAnswer, type Knowledge } from "@/lib/assistant/local";
import { youtubeId } from "@/lib/youtube";

const kb: Knowledge = {
  brand: "SourceHub",
  products: [
    { slug: "shopnest", title: "ShopNest — Laravel E-commerce Platform", category: "E-commerce Website", price: 1800, regular: 2000, tech: ["Laravel", "PHP"], short: "Full online store", membership: true },
    { slug: "dashly", title: "Dashly — React Admin Dashboard", category: "React Applications", price: 1800, regular: 2000, tech: ["React"], short: "Admin dashboard", membership: false },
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
    expect(a).toContain("এগুলো আপনার কাজে লাগতে পারে");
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
    expect(a).toContain("এগুলো আপনার কাজে লাগতে পারে");
    expect(a).toContain("/products/shopnest");
    expect(localAnswer("বাংলায় বলো", kb, ["membership price?"])).toContain("মেম্বারশিপ প্ল্যান");
  });
  it('"english please" switches back, and the chosen language sticks for short follow-ups', () => {
    expect(localAnswer("english e bolo", kb, ["membership koto?"])).toContain("Our membership plans");
    expect(localAnswer("laravel", kb, ["bangla dao"])).toContain("এগুলো আপনার কাজে লাগতে পারে");
  });
  it('"dam koto?" uses the earlier product question, or shows the price range', () => {
    expect(localAnswer("dam koto?", kb, ["laravel ecommerce ache?"])).toContain("৳1,800");
    expect(localAnswer("dam koto?", kb)).toContain("দাম ৳1,800");
    expect(localAnswer("price?", kb)).toContain("Our products cost ৳1,800");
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
