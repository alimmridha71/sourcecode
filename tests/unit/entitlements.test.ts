import { describe, expect, it } from "vitest";
import { decideDownloadAccess, type AccessInput, type AccessMembership } from "@/lib/entitlements";

const now = new Date("2026-11-29T12:00:00Z");
const product = { id: "p1", status: "published" as const, membership_eligible: true };
const ent = (over = {}) => ({ id: "e1", status: "active" as const, source: "purchase" as const, download_limit: null, downloads_used: 0, expires_at: null, ...over });
const mem = (over: Partial<AccessMembership> = {}, plan: Partial<AccessMembership["plan"]> = {}): AccessMembership => ({
  id: "m1",
  status: "active",
  expires_at: "2027-01-01T00:00:00Z",
  downloads_used: 0,
  downloadsLast24h: 0,
  plan: { all_eligible_products: true, includedProductIds: [], daily_download_limit: 10, total_download_limit: null, ...plan },
  ...over,
});
const input = (over: Partial<AccessInput> = {}): AccessInput => ({ now, profileStatus: "active", product, entitlement: null, memberships: [], ...over });

describe("decideDownloadAccess", () => {
  it("rejects users with no purchase and no membership", () => {
    expect(decideDownloadAccess(input())).toEqual({ allowed: false, reason: "not_entitled" });
  });
  it("allows a purchaser", () => {
    expect(decideDownloadAccess(input({ entitlement: ent() }))).toMatchObject({ allowed: true, via: "purchase", entitlementId: "e1", remaining: null });
  });
  it("enforces purchase download limits", () => {
    expect(decideDownloadAccess(input({ entitlement: ent({ download_limit: 3, downloads_used: 3 }), product: { ...product, membership_eligible: false } }))).toEqual({
      allowed: false,
      reason: "download_limit_reached",
    });
    expect(decideDownloadAccess(input({ entitlement: ent({ download_limit: 3, downloads_used: 1 }) }))).toMatchObject({ allowed: true, remaining: 2 });
  });
  it("rejects revoked and expired entitlements", () => {
    const np = { ...product, membership_eligible: false };
    expect(decideDownloadAccess(input({ product: np, entitlement: ent({ status: "revoked" }) }))).toEqual({ allowed: false, reason: "entitlement_revoked" });
    expect(decideDownloadAccess(input({ product: np, entitlement: ent({ expires_at: "2026-01-01T00:00:00Z" }) }))).toEqual({ allowed: false, reason: "entitlement_expired" });
  });
  it("allows active members for eligible products", () => {
    expect(decideDownloadAccess(input({ memberships: [mem()] }))).toMatchObject({ allowed: true, via: "membership", membershipId: "m1", remaining: 10 });
  });
  it("rejects expired memberships", () => {
    expect(decideDownloadAccess(input({ memberships: [mem({ expires_at: "2026-11-01T00:00:00Z" })] }))).toEqual({ allowed: false, reason: "membership_expired" });
    expect(decideDownloadAccess(input({ memberships: [mem({ status: "revoked" })] }))).toEqual({ allowed: false, reason: "membership_expired" });
  });
  it("lifetime membership (no expiry) stays active", () => {
    expect(decideDownloadAccess(input({ memberships: [mem({ expires_at: null })] })).allowed).toBe(true);
  });
  it("does not give membership access to non-eligible products", () => {
    expect(decideDownloadAccess(input({ product: { ...product, membership_eligible: false }, memberships: [mem()] }))).toEqual({ allowed: false, reason: "not_entitled" });
  });
  it("respects plan product lists when not all-eligible", () => {
    expect(decideDownloadAccess(input({ memberships: [mem({}, { all_eligible_products: false, includedProductIds: ["other"] })] })).allowed).toBe(false);
    expect(decideDownloadAccess(input({ memberships: [mem({}, { all_eligible_products: false, includedProductIds: ["p1"] })] })).allowed).toBe(true);
  });
  it("enforces membership daily and total limits", () => {
    expect(decideDownloadAccess(input({ memberships: [mem({ downloadsLast24h: 10 })] }))).toEqual({ allowed: false, reason: "membership_daily_limit" });
    expect(decideDownloadAccess(input({ memberships: [mem({ downloads_used: 5 }, { total_download_limit: 5 })] }))).toEqual({ allowed: false, reason: "membership_total_limit" });
  });
  it("membership never grants access to unpublished products", () => {
    expect(decideDownloadAccess(input({ product: { ...product, status: "archived" }, memberships: [mem()] })).allowed).toBe(false);
  });
  it("purchasers keep access to archived products", () => {
    expect(decideDownloadAccess(input({ product: { ...product, status: "archived" }, entitlement: ent() })).allowed).toBe(true);
  });
  it("blocks suspended accounts even with a purchase", () => {
    expect(decideDownloadAccess(input({ profileStatus: "suspended", entitlement: ent() }))).toEqual({ allowed: false, reason: "suspended" });
  });
});
