/**
 * Keyword-based answers used when no AI key is configured (or the AI call fails).
 * Understands English, Bangla (বাংলা) and Banglish (Bangla written in English letters).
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

export type Lang = "en" | "bn";

/** Grammar words (English, Banglish, Bangla) — ignored when matching products. */
const STOP = new Set(
  [
    "a an the is are i me my you your we our for to of in on and or with do does can how what which any have has need want please show give tell about this that it be",
    "price cost good best some all one get buy sell send hi hello hey thanks thank ok okay yes no",
    "ki kono ache ase achhe asey nai nei amar ami apni apnar apnader tumi tomar ta ti te er e ar o r ba kivabe kibhabe kemne kemon koto dam daam taka tk",
    "dao den din daw dew bolo bolen bolun bujhi bujhao bujhai lagbe lage chai chaai korbo korte kori koren kore hobe hoy hoi jabe pabo pai pawa paoa",
    "kothay kothai kobe keno jonno jnno theke diye dia niye nia sathe moto valo bhalo vai bhai apu sir vaiya plz pls",
    "bangla bangle banglay bengali english inglish ingreji engliash",
    "কি কী কোন কোনো আছে নাই নেই আমার আমি আপনি আপনার টা টি তে এর এ আর ও বা কিভাবে কীভাবে কত দাম টাকা দাও দেন দিন বলো বলেন বলুন লাগবে চাই করবো করতে হবে পাবো কোথায় কেন জন্য থেকে দিয়ে সাথে মতো ভালো ভাই বাংলা বাংলায় ইংরেজি",
  ]
    .join(" ")
    .split(" "),
);

/** Bangla / Banglish product words → the English words used in the catalogue. */
const SYNONYMS: Record<string, string[]> = {
  ওয়েবসাইট: ["website"],
  ওয়েব: ["website"],
  সাইট: ["website"],
  web: ["website"],
  site: ["website"],
  websit: ["website"],
  wabsite: ["website"],
  ইকমার্স: ["ecommerce"],
  কমার্স: ["ecommerce"],
  ecom: ["ecommerce"],
  shop: ["ecommerce", "store"],
  dokan: ["ecommerce", "store"],
  দোকান: ["ecommerce", "store"],
  শপ: ["ecommerce"],
  অ্যাপ: ["app"],
  এপ: ["app"],
  অ্যাপস: ["app"],
  apps: ["app"],
  mobile: ["app", "flutter"],
  মোবাইল: ["app", "flutter"],
  android: ["app", "flutter"],
  ওয়ার্ডপ্রেস: ["wordpress"],
  wp: ["wordpress"],
  লারাভেল: ["laravel"],
  পিএইচপি: ["php"],
  রিয়েক্ট: ["react"],
  নেক্সট: ["next.js"],
  nextjs: ["next.js"],
  ফ্লাটার: ["flutter"],
  ড্যাশবোর্ড: ["dashboard"],
  এডমিন: ["admin"],
  অ্যাডমিন: ["admin"],
  টেমপ্লেট: ["template"],
  থিম: ["theme"],
  প্লাগইন: ["plugin"],
  এক্সটেনশন: ["extension"],
  এআই: ["ai"],
  সাস: ["saas"],
  অটোমেশন: ["automation"],
  পোর্টফোলিও: ["portfolio"],
  ব্লগ: ["blog"],
  স্কুল: ["school"],
  হাসপাতাল: ["hospital"],
  ডেলিভারি: ["delivery"],
  এজেন্সি: ["agency"],
  ল্যান্ডিং: ["landing"],
};

const BANGLISH = new Set(
  "ache ase achhe asey nai nei amar ami apni apnar apnader tumi koto dam daam kivabe kibhabe kemne kemon kinbo kinte kinle dao den din daw bolo bolen bolun lagbe chai chaai korbo korte kori hobe jabe pabo kothay kobe keno jonno theke diye valo bhalo vai bhai apu taka ki kono ta ti er ar sobcheye kom beshi sosta sasta".split(" "),
);

function norm(s: string) {
  return s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

function rawTokens(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/e-commerce/g, "ecommerce")
    .replace(/ই-কমার্স/g, "ইকমার্স")
    // \p{M} keeps Bangla vowel signs (া ি ে …) inside words.
    .split(/[^\p{L}\p{M}\p{N}.+#]+/u)
    .filter(Boolean);
}

/** Meaningful search words, with Bangla/Banglish words translated to catalogue words. */
export function searchTerms(s: string) {
  const out = new Set<string>();
  for (const t of rawTokens(s)) {
    if (STOP.has(t)) continue;
    const syn = SYNONYMS[t];
    if (syn) syn.forEach((x) => out.add(x));
    else if (t.length > 1) out.add(t);
  }
  return [...out];
}

/** Bangla script or Banglish → answer in Bangla; otherwise English. */
export function detectLang(text: string): Lang {
  if (/[ঀ-৿]/.test(text)) return "bn";
  const toks = rawTokens(text);
  const hits = toks.filter((t) => BANGLISH.has(t)).length;
  return hits >= 1 && hits / Math.max(1, toks.length) >= 0.2 ? "bn" : "en";
}

/** "bangla dao", "banglay bolo", "বাংলায়", "in english", "english e bolo" → the language asked for. */
export function requestedLang(text: string): Lang | null {
  const t = text.toLowerCase();
  if (/(বাংলা|bangla|bangle|banglay|bengali)/.test(t)) return "bn";
  if (/(english|inglish|engliash|ingreji|ইংরেজি|ইংলিশ)/.test(t)) return "en";
  return null;
}

const money = (n: number) => `৳${Math.round(n).toLocaleString("en-US")}`;
const has = (text: string, words: string[]) => words.some((w) => text.includes(w));
/** Whole-word check for short Latin words like "hi" (so "hi" doesn't match "shipping"). */
const hasWord = (text: string, words: string[]) => rawTokens(text).some((t) => words.includes(t));

function scoreProduct(p: KbProduct, q: string[]) {
  const title = norm(p.title);
  const hay = norm(`${p.title} ${p.category ?? ""} ${p.tech.join(" ")} ${p.short}`);
  let score = 0;
  for (const t of q) {
    const n = norm(t);
    if (!n) continue;
    if (title.includes(n)) score += 3;
    else if (hay.includes(n)) score += 1;
  }
  return score;
}

function bestFaq(faqs: KbFaq[], q: string[]) {
  let best: { f: KbFaq; s: number } | null = null;
  for (const f of faqs) {
    const qn = norm(f.question);
    const hay = norm(`${f.question} ${f.answer}`);
    const s = q.reduce((acc, t) => acc + (qn.includes(norm(t)) ? 2 : hay.includes(norm(t)) ? 1 : 0), 0);
    if (s > 0 && (!best || s > best.s)) best = { f, s };
  }
  return best?.f ?? null;
}

function productLine(p: KbProduct, lang: Lang) {
  if (lang === "bn") return `• ${p.title} — ${money(p.price)}${p.regular > p.price ? ` (আগে ${money(p.regular)})` : ""}${p.membership ? ", মেম্বারশিপে ফ্রি" : ""}\n  /products/${p.slug}`;
  return `• ${p.title} — ${money(p.price)}${p.regular > p.price ? ` (was ${money(p.regular)})` : ""}${p.membership ? ", included in membership" : ""}\n  /products/${p.slug}`;
}

function intervalLabel(i: string, lang: Lang) {
  if (lang === "bn") return i === "lifetime" ? " (একবারই পেমেন্ট)" : i === "monthly" ? "/মাস" : "/বছর";
  return i === "lifetime" ? " (one-time)" : i === "monthly" ? "/month" : "/year";
}

/**
 * Answers the latest question. `history` = the customer's earlier messages (oldest first).
 * A pure language request ("bangla dao", "english please") repeats the previous answer in that language.
 */
export function localAnswer(question: string, kb: Knowledge, history: string[] = []): string {
  const switchTo = requestedLang(question);
  if (switchTo && searchTerms(question).length === 0) {
    const previous = [...history].reverse().find((h) => !(requestedLang(h) && searchTerms(h).length === 0));
    if (previous) return answer(previous, kb, switchTo);
    return switchTo === "bn"
      ? "অবশ্যই, এখন থেকে বাংলায় বলছি। কোন ধরনের ওয়েবসাইট বা সোর্স কোড খুঁজছেন? যেমন: ই-কমার্স, Laravel, WordPress, মোবাইল অ্যাপ।"
      : "Sure, I'll answer in English. What are you looking for? For example: e-commerce, Laravel, WordPress, mobile app.";
  }
  const lang = switchTo ?? conversationLang(question, history);
  // "dam koto?" / "price?" with no product named: price of what they asked about before, or the price range.
  if (searchTerms(question).length === 0 && has(question.toLowerCase(), ["koto", "dam", "daam", "price", "cost", "how much", "কত", "দাম"])) {
    const previous = [...history].reverse().find((h) => searchTerms(h).length > 0);
    if (previous) return answer(previous, kb, lang);
    return priceOverview(kb, lang);
  }
  return answer(question, kb, lang);
}

function priceOverview(kb: Knowledge, lang: Lang) {
  if (!kb.products.length) return lang === "bn" ? "সব প্রোডাক্ট: /products" : "All products: /products";
  const prices = kb.products.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = min === max ? money(min) : `${money(min)} – ${money(max)}`;
  const lifetime = kb.plans.find((p) => p.interval === "lifetime");
  if (lang === "bn") {
    return `আমাদের প্রোডাক্টের দাম ${range}।${lifetime ? ` সব প্রোডাক্ট একসাথে চাইলে ${lifetime.name}: ${money(lifetime.price)} (একবারই পেমেন্ট)।` : ""}\nকোন প্রোডাক্টের দাম জানতে চান? নাম বা ধরন লিখুন। সব প্রোডাক্ট: /products`;
  }
  return `Our products cost ${range}.${lifetime ? ` To get everything, ${lifetime.name} is ${money(lifetime.price)} (one-time).` : ""}\nWhich product are you interested in? All products: /products`;
}

/** The message's own language; a neutral message (e.g. just "laravel") keeps the language the customer chose earlier. */
function conversationLang(question: string, history: string[]): Lang {
  if (detectLang(question) === "bn") return "bn";
  const neutral = rawTokens(question).length <= 3 && !/\b(do|does|is|are|have|what|how|show|which|can|please)\b/i.test(question);
  if (!neutral) return "en";
  for (const h of [...history].reverse()) {
    const asked = requestedLang(h);
    if (asked && searchTerms(h).length === 0) return asked;
    if (detectLang(h) === "bn") return "bn";
  }
  return "en";
}

function answer(question: string, kb: Knowledge, lang: Lang): string {
  const raw = question.toLowerCase();
  const q = searchTerms(question);
  const bn = lang === "bn";
  const namesProduct = q.some((t) => norm(t).length > 2 && kb.products.some((p) => norm(p.title).includes(norm(t))));

  if (q.length === 0 && (hasWord(raw, ["hi", "hello", "hey", "salam", "assalamualaikum", "assalamu"]) || has(raw, ["আসসালাম", "সালাম", "হ্যালো"]))) {
    return bn
      ? `ওয়ালাইকুম আসসালাম! ${kb.brand}-এ স্বাগতম। কোন ধরনের ওয়েবসাইট, অ্যাপ বা সোর্স কোড খুঁজছেন?`
      : `Hello! Welcome to ${kb.brand}. What kind of website, app or source code are you looking for?`;
  }
  if (has(raw, ["membership", "membarship", "member", "lifetime", "all access", "মেম্বার", "সদস্য", "সব প্রোডাক্ট", "sob product"]) && kb.plans.length) {
    const lines = kb.plans.map((p) => `• ${p.name}: ${money(p.price)}${intervalLabel(p.interval, lang)}`);
    return bn
      ? `আমাদের মেম্বারশিপ প্ল্যান (মেম্বারশিপে অনেক প্রোডাক্ট ফ্রি ডাউনলোড):\n${lines.join("\n")}\nবিস্তারিত ও তুলনা: /membership`
      : `Our membership plans:\n${lines.join("\n")}\nDetails and comparison: /membership`;
  }
  if (has(raw, ["refund", "ferot", "ফেরত", "রিফান্ড"])) {
    const faq = bestFaq(kb.faqs, ["refund"]);
    return bn ? "রিফান্ড আমাদের রিফান্ড পলিসি অনুযায়ী দেওয়া হয়। বিস্তারিত: /pages/refund-policy" : faq?.answer ?? "Please see our refund policy: /pages/refund-policy";
  }
  if (!namesProduct && has(raw, ["bkash", "bikash", "nagad", "rocket", "payment", "pement", "pay ", "card", "kinbo", "kinte", "kivabe kin", "kibhabe kin", "order kor", "order kiv", "how to buy", "বিকাশ", "নগদ", "পেমেন্ট", "কিনবো", "কিনতে", "অর্ডার"])) {
    if (kb.payments.length) {
      return bn
        ? `পেমেন্ট করা যায়: ${kb.payments.join(", ")}।\nকিভাবে কিনবেন: প্রোডাক্ট Add to cart → Checkout → পেমেন্ট। পেমেন্ট যাচাই হলেই My Downloads থেকে ডাউনলোড: /account/downloads`
        : `You can pay with: ${kb.payments.join(", ")}.\nHow to buy: Add to cart → Checkout → pay. Once the payment is verified, download from My Downloads: /account/downloads`;
    }
    const wa = kb.whatsapp ? ` https://wa.me/${kb.whatsapp}` : "";
    return bn
      ? `অনলাইন পেমেন্ট শিগগিরই চালু হচ্ছে। এখনই কিনতে প্রোডাক্ট কার্টে রেখে Checkout-এ আপনার নম্বর দিন, আমরা কল করে bKash/Nagad-এ অর্ডার নিয়ে নেবো। অথবা WhatsApp করুন:${wa}`
      : `Online payment is being set up. To buy now, add the product to your cart and leave your number at checkout — we'll call you and take the order via bKash/Nagad. Or message us on WhatsApp:${wa}`;
  }
  if (!namesProduct && has(raw, ["download", "daunlod", "file", "ডাউনলোড", "ফাইল", "kothay pabo", "kivabe pabo", "কোথায় পাবো"])) {
    return bn
      ? "পেমেন্ট যাচাই হলেই প্রোডাক্ট My Downloads-এ চলে আসে। লিংক কয়েক মিনিট কাজ করে, আবার চাপলে নতুন লিংক পাবেন: /account/downloads"
      : "Once your payment is verified, the product appears in My Downloads. Each download link works for a few minutes; click again for a fresh one: /account/downloads";
  }
  if (has(raw, ["contact", "support", "help", "problem", "somossa", "jogajog", "whatsapp", "যোগাযোগ", "সমস্যা", "সাপোর্ট", "সাহায্য"])) {
    const ways = [kb.whatsapp ? `WhatsApp: https://wa.me/${kb.whatsapp}` : null, kb.email ? `Email: ${kb.email}` : null, bn ? "সাপোর্ট টিকেট: /account/support/new" : "Support ticket: /account/support/new"].filter(Boolean);
    return `${bn ? "আমাদের সাথে যোগাযোগ করুন:" : "You can reach us via:"}\n${ways.join("\n")}`;
  }

  const cheapest = has(raw, ["cheap", "lowest", "sasta", "sosta", "kom dam", "sobcheye kom", "সস্তা", "কম দাম", "সবচেয়ে কম"]);
  let ranked = kb.products
    .map((p) => ({ p, s: scoreProduct(p, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.p.price - b.p.price);
  if (cheapest) ranked = (ranked.length ? ranked : kb.products.map((p) => ({ p, s: 1 }))).sort((a, b) => a.p.price - b.p.price);
  if (ranked.length) {
    const lines = ranked.slice(0, 3).map(({ p }) => productLine(p, lang));
    return `${bn ? "এগুলো আপনার কাজে লাগতে পারে:" : "These might be what you're looking for:"}\n${lines.join("\n")}`;
  }

  const faq = bestFaq(kb.faqs, q);
  if (faq && !bn) return faq.answer;

  return bn
    ? `দুঃখিত, এটা ঠিক খুঁজে পাইনি। প্রোডাক্টের ধরন বা টেকনোলজি লিখুন, যেমন "ই-কমার্স ওয়েবসাইট", "Laravel", "WordPress", "মোবাইল অ্যাপ"। সব প্রোডাক্ট: /products`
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
