/**
 * Pure download-access decision. The server loads the facts from the database
 * (never from the browser) and this function decides. The database function
 * consume_download re-checks limits atomically when the download is recorded.
 */

export type AccessEntitlement = {
  id: string;
  status: "active" | "revoked" | "expired";
  source: "purchase" | "admin_grant";
  download_limit: number | null;
  downloads_used: number;
  expires_at: string | null;
};

export type AccessMembership = {
  id: string;
  status: "active" | "expired" | "cancelled" | "revoked";
  expires_at: string | null;
  downloads_used: number;
  downloadsLast24h: number;
  plan: {
    all_eligible_products: boolean;
    includedProductIds: string[];
    daily_download_limit: number | null;
    total_download_limit: number | null;
  };
};

export type AccessInput = {
  now: Date;
  profileStatus: "active" | "suspended";
  product: { id: string; status: "draft" | "published" | "archived" | "pending_review" | "rejected"; membership_eligible: boolean };
  entitlement: AccessEntitlement | null;
  memberships: AccessMembership[];
};

export type AccessDenied =
  | "suspended"
  | "not_entitled"
  | "entitlement_revoked"
  | "entitlement_expired"
  | "download_limit_reached"
  | "membership_expired"
  | "membership_daily_limit"
  | "membership_total_limit";

export type AccessDecision =
  | { allowed: true; via: "purchase" | "admin_grant"; entitlementId: string; remaining: number | null }
  | { allowed: true; via: "membership"; membershipId: string; remaining: number | null }
  | { allowed: false; reason: AccessDenied };

export const accessDeniedMessages: Record<AccessDenied, string> = {
  suspended: "Your account is suspended. Please contact support.",
  not_entitled: "You do not have access to this product.",
  entitlement_revoked: "Access to this product has been revoked.",
  entitlement_expired: "Your download period for this product has expired.",
  download_limit_reached: "You have reached the download limit for this product.",
  membership_expired: "Your membership has expired.",
  membership_daily_limit: "You have reached your membership's daily download limit.",
  membership_total_limit: "You have reached your membership's total download limit.",
};

function isLive(expiresAt: string | null, now: Date) {
  return expiresAt === null || new Date(expiresAt) > now;
}

export function decideDownloadAccess(input: AccessInput): AccessDecision {
  const { now, entitlement: e, product } = input;
  if (input.profileStatus !== "active") return { allowed: false, reason: "suspended" };

  let purchaseDenial: AccessDenied | null = null;
  if (e) {
    if (e.status === "revoked") purchaseDenial = "entitlement_revoked";
    else if (e.status === "expired" || !isLive(e.expires_at, now)) purchaseDenial = "entitlement_expired";
    else if (e.download_limit !== null && e.downloads_used >= e.download_limit) purchaseDenial = "download_limit_reached";
    else {
      return {
        allowed: true,
        via: e.source,
        entitlementId: e.id,
        remaining: e.download_limit === null ? null : e.download_limit - e.downloads_used,
      };
    }
  }

  // Membership access: only for membership-eligible, published products covered by the plan.
  let membershipDenial: AccessDenied | null = null;
  if (product.membership_eligible && product.status === "published") {
    const covering = input.memberships.filter(
      (m) => m.plan.all_eligible_products || m.plan.includedProductIds.includes(product.id),
    );
    for (const m of covering) {
      if (m.status !== "active" || !isLive(m.expires_at, now)) {
        membershipDenial ??= "membership_expired";
        continue;
      }
      if (m.plan.total_download_limit !== null && m.downloads_used >= m.plan.total_download_limit) {
        membershipDenial = "membership_total_limit";
        continue;
      }
      if (m.plan.daily_download_limit !== null && m.downloadsLast24h >= m.plan.daily_download_limit) {
        membershipDenial = "membership_daily_limit";
        continue;
      }
      const remaining =
        m.plan.daily_download_limit === null ? null : m.plan.daily_download_limit - m.downloadsLast24h;
      return { allowed: true, via: "membership", membershipId: m.id, remaining };
    }
  }

  return { allowed: false, reason: purchaseDenial ?? membershipDenial ?? "not_entitled" };
}
