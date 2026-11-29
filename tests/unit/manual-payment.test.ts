import { describe, expect, it } from "vitest";
import { manualMethods, normalizeBdMobile, normalizeTrxId, isManualMethod } from "@/lib/payments/manual";
import { checkoutSchema } from "@/lib/validation/schemas";

const settings = { enabled: true, bkash_number: "01711-000000", nagad_number: "", account_type: "personal", verify_hours: 6, instructions: "" };

describe("manual wallet payments", () => {
  it("only offers methods that are enabled and have a valid number", () => {
    expect(manualMethods(settings).map((m) => m.id)).toEqual(["bkash_manual"]);
    expect(manualMethods({ ...settings, enabled: false })).toEqual([]);
    expect(manualMethods({ ...settings, bkash_number: "12345" })).toEqual([]);
    expect(manualMethods({ ...settings, nagad_number: "+8801811000000" }).map((m) => m.id)).toEqual(["bkash_manual", "nagad_manual"]);
  });
  it("labels personal vs merchant accounts correctly", () => {
    expect(manualMethods(settings)[0].label).toBe("bKash (Send Money)");
    expect(manualMethods({ ...settings, account_type: "merchant" })[0].label).toBe("bKash (Payment)");
  });
  it("normalises Bangladeshi mobile numbers", () => {
    expect(normalizeBdMobile("+880 1711-000000")).toBe("01711000000");
    expect(normalizeBdMobile("01211000000")).toBeNull();
  });
  it("normalises transaction IDs", () => {
    expect(normalizeTrxId(" 9c7a6b5d4e ")).toBe("9C7A6B5D4E");
    expect(normalizeTrxId("abc")).toBeNull();
    expect(normalizeTrxId("9C7A-6B5D")).toBeNull();
  });
  it("recognises manual method ids", () => {
    expect(isManualMethod("bkash_manual")).toBe(true);
    expect(isManualMethod("bkash")).toBe(false);
  });

  const base = {
    customer_name: "Rahim",
    customer_email: "r@example.com",
    customer_phone: "01711000000",
    payment_method: "bkash_manual",
    idempotency_key: "7d7b7c64-8d6f-4f43-8d1d-7e4c1c0a2a11",
    accept_terms: "on",
  };
  it("checkout requires the sender number and TrxID for manual methods", () => {
    expect(checkoutSchema.safeParse(base).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, sender_number: "01711000000", trx_id: "9C7A6B5D4E" }).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...base, sender_number: "123", trx_id: "9C7A6B5D4E" }).success).toBe(false);
  });
  it("online gateways do not need them", () => {
    expect(checkoutSchema.safeParse({ ...base, payment_method: "sslcommerz" }).success).toBe(true);
  });
});
