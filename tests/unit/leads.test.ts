import { describe, expect, it } from "vitest";
import { fillTemplate, isAllowedWebhookUrl, leadStats, phoneKey, productSummary, toCsv, whatsappLink, whatsappNumber } from "@/lib/commerce/leads";

describe("incomplete orders helpers", () => {
  it("normalises Bangladeshi phone numbers", () => {
    expect(phoneKey("+880 1712-345678")).toBe("1712345678");
    expect(phoneKey("01712345678")).toBe("1712345678");
    expect(phoneKey("12345")).toBeNull();
    expect(whatsappNumber("01712345678")).toBe("8801712345678");
    expect(whatsappNumber("+8801712345678")).toBe("8801712345678");
    expect(whatsappNumber("abc")).toBeNull();
  });

  it("fills message templates and builds a wa.me link", () => {
    const msg = fillTemplate("Hi {name}, {product} {total} → {link} {unknown}", { name: "Rahim", product: "ShopNest", total: "৳1,800", link: "https://x.test/cart" });
    expect(msg).toBe("Hi Rahim, ShopNest ৳1,800 → https://x.test/cart {unknown}");
    expect(whatsappLink("01712345678", "হ্যালো")).toBe(`https://wa.me/8801712345678?text=${encodeURIComponent("হ্যালো")}`);
    expect(whatsappLink("", "x")).toBeNull();
  });

  it("summarises products", () => {
    expect(productSummary([])).toBe("");
    expect(productSummary([{ title: "A", slug: "a", price: 1, quantity: 1 }])).toBe("A");
    expect(productSummary([{ title: "A", slug: "a", price: 1, quantity: 1 }, { title: "B", slug: "b", price: 1, quantity: 1 }])).toBe("A + 1 more");
  });

  it("counts today / week / month in Bangladesh time and the recovery rate", () => {
    const now = new Date("2026-11-29T10:00:00Z"); // Sunday 16:00 in Dhaka
    const rows = [
      { status: "incomplete" as const, total: 1800, created_at: "2026-11-29T05:00:00Z" }, // today
      { status: "converted" as const, total: 1800, created_at: "2026-11-28T19:00:00Z" }, // today in Dhaka (01:00 on the 29th)
      { status: "contacted" as const, total: 2000, created_at: "2026-11-27T19:00:00Z" }, // Saturday → this week
      { status: "lost" as const, total: 1800, created_at: "2026-11-02T00:00:00Z" }, // this month
    ];
    const s = leadStats(rows, now);
    expect(s.today).toEqual({ total: 2, open: 1, converted: 1 });
    expect(s.week.total).toBe(3);
    expect(s.month.total).toBe(4);
    expect(s.recoveryRate).toBe(25);
    expect(s.openValue).toBe(3800);
  });

  it("writes CSV safely (quotes and formula injection)", () => {
    expect(toCsv(["a", "b"], [["x,y", "=HYPERLINK(1)"], [null, 'say "hi"']])).toBe(`a,b\r\n"x,y",'=HYPERLINK(1)\r\n,"say ""hi"""`);
  });

  it("only allows public https webhooks", () => {
    expect(isAllowedWebhookUrl("https://n8n.example.com/webhook/abc")).toBe(true);
    expect(isAllowedWebhookUrl("http://n8n.example.com/webhook")).toBe(false);
    expect(isAllowedWebhookUrl("https://localhost/x")).toBe(false);
    expect(isAllowedWebhookUrl("https://169.254.169.254/latest")).toBe(false);
    expect(isAllowedWebhookUrl("https://user:pw@example.com/x")).toBe(false);
    expect(isAllowedWebhookUrl("not a url")).toBe(false);
  });
});
