/**
 * Keyword-based answers used when no AI key is configured (or the AI call fails).
 * Pure functions over the store's own data — never invents products or prices.
 */

export type KbProduct = {
  slug: string;
  title: string;
  category: string | null;
  price: number;
  regular: number;
  tech: string[];
  short: string;
  membership: boolean;
};
export type KbFaq = { question: string; answer: string };
export type KbPlan = { name: string; slug: string; price: number; interval: string };
export type Knowledge = {
  brand: string;
  products: KbProduct[];
  faqs: KbFaq[];
  plans: KbPlan[];
  payments: string[];
  whatsapp: string | null;
  email: string | null;
};

const STOP = new Set(
  "a an the is are i me my you your we our for to of in on and or with do does can how what which any have has need want please show give tell about this that it be price cost ki kono ache amar ami ta te er e ar kivabe koto"
    .split(" "),
);

function tokens(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .split(/[^\p{L}\p{N}.+#]+/u)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

const money = (n: number) => `৳${Math.round(n).toLocaleString("en-US")}`;

function scoreProduct(p: KbProduct, q: string[]) {
  const hay = `${p.title} ${p.category ?? ""} ${p.tech.join(" ")} ${p.short}`.toLowerCase();
  let score = 0;
  for (const t of q) {
    if (p.title.toLowerCase().includes(t)) score += 3;
    else if (hay.includes(t)) score += 1;
  }
  return score;
}

function bestFaq(faqs: KbFaq[], q: string[]) {
  let best: { f: KbFaq; s: number } | null = null;
  for (const f of faqs) {
    const hay = `${f.question} ${f.answer}`.toLowerCase();
    const s = q.reduce((acc, t) => acc + (f.question.toLowerCase().includes(t) ? 2 : hay.includes(t) ? 1 : 0), 0);
    if (s > 0 && (!best || s > best.s)) best = { f, s };
  }
  return best?.f ?? null;
}

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));

export function localAnswer(question: string, kb: Knowledge): string {
  const raw = question.toLowerCase();
  const q = tokens(question);
  const bn = /[ঀ-৿]/.test(question);

  if (has(raw, ["membership", "member", "lifetime", "মেম্বার", "সদস্য", "all access"]) && kb.plans.length) {
    const lines = kb.plans.map((p) => `• ${p.name}: ${money(p.price)}${p.interval === "lifetime" ? " (one-time)" : p.interval === "monthly" ? "/month" : "/year"}`);
    return `${bn ? "আমাদের মেম্বারশিপ প্ল্যান:" : "Our membership plans:"}\n${lines.join("\n")}\n${bn ? "বিস্তারিত ও তুলনা:" : "Details and comparison:"} /membership`;
  }
  if (has(raw, ["bkash", "nagad", "rocket", "payment", "pay ", "card", "বিকাশ", "নগদ", "পেমেন্ট"])) {
    return kb.payments.length
      ? `${bn ? "পেমেন্ট করা যায়:" : "You can pay with:"} ${kb.payments.join(", ")}.\n${bn ? "কেনার পর My Downloads থেকে ডাউনলোড করবেন।" : "After payment, download from My Downloads."} /account/downloads`
      : bn
        ? "অনলাইন পেমেন্ট শিগগিরই চালু হবে। এখনই কিনতে WhatsApp-এ যোগাযোগ করুন।"
        : "Online payment is being set up. Please contact us on WhatsApp to buy right now.";
  }
  if (has(raw, ["download", "ডাউনলোড", "file", "ফাইল"]) && !q.some((t) => kb.products.some((p) => p.title.toLowerCase().includes(t)))) {
    return bn
      ? "পেমেন্ট যাচাই হলেই প্রোডাক্ট My Downloads-এ চলে আসে। লিংক কয়েক মিনিটের জন্য কাজ করে, আবার চাপলে নতুন লিংক পাবেন: /account/downloads"
      : "Once your payment is verified, the product appears in My Downloads. Each download link works for a few minutes; click again for a fresh one: /account/downloads";
  }
  if (has(raw, ["contact", "support", "help", "problem", "যোগাযোগ", "সমস্যা", "সাপোর্ট"])) {
    const ways = [kb.whatsapp ? `WhatsApp: https://wa.me/${kb.whatsapp}` : null, kb.email ? `Email: ${kb.email}` : null, "Support ticket: /account/support/new"].filter(Boolean);
    return `${bn ? "যোগাযোগ করতে পারেন:" : "You can reach us via:"}\n${ways.join("\n")}`;
  }

  const ranked = kb.products
    .map((p) => ({ p, s: scoreProduct(p, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);
  if (ranked.length) {
    const lines = ranked.map(({ p }) => `• ${p.title} — ${money(p.price)}${p.regular > p.price ? ` (was ${money(p.regular)})` : ""}${p.membership ? ", included in membership" : ""}\n  /products/${p.slug}`);
    return `${bn ? "এগুলো আপনার কাজে লাগতে পারে:" : "These might be what you're looking for:"}\n${lines.join("\n")}`;
  }

  const faq = bestFaq(kb.faqs, q);
  if (faq) return `${faq.answer}`;

  return bn
    ? `দুঃখিত, ঠিক বুঝতে পারিনি। প্রোডাক্টের নাম বা ধরন লিখুন (যেমন "e-commerce", "Laravel", "WordPress")। সব প্রোডাক্ট: /products`
    : `Sorry, I couldn't find that. Try a product type or technology (e.g. "e-commerce", "Laravel", "WordPress"). Browse everything: /products`;
}

/** Compact, stable text block describing the catalogue for the AI system prompt. */
export function knowledgeText(kb: Knowledge) {
  const products = kb.products
    .map((p) => `- ${p.title} | /products/${p.slug} | ${p.category ?? "Uncategorised"} | price ${money(p.price)}${p.regular > p.price ? ` (regular ${money(p.regular)})` : ""} | ${p.tech.join(", ")}${p.membership ? " | included in membership" : ""} | ${p.short}`)
    .join("\n");
  const plans = kb.plans.map((p) => `- ${p.name} (/checkout?plan=${p.slug}): ${money(p.price)} ${p.interval}`).join("\n");
  const faqs = kb.faqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n");
  return `PRODUCTS (${kb.products.length})\n${products}\n\nMEMBERSHIP PLANS (compare at /membership)\n${plans}\n\nPAYMENT METHODS: ${kb.payments.join(", ") || "online payment not enabled yet; buyers can contact support"}\nCONTACT: ${kb.whatsapp ? `WhatsApp https://wa.me/${kb.whatsapp}` : ""} ${kb.email ? `email ${kb.email}` : ""}; support tickets at /account/support/new\nUSEFUL PAGES: /products, /categories, /membership, /reviews, /cart, /account/downloads, /pages/refund-policy\n\nFAQ\n${faqs}`;
}
