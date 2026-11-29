/** Pure license activation policy. */
export type LicenseState = {
  status: "active" | "revoked" | "expired";
  expires_at: string | null;
  max_activations: number; // 0 = unlimited
  activations: { domain: string; deactivated_at: string | null }[];
};

export type ActivationDecision =
  | { ok: true; already: boolean; used: number; max: number }
  | { ok: false; reason: "revoked" | "expired" | "limit_reached" };

export function decideActivation(lic: LicenseState, domain: string, now = new Date()): ActivationDecision {
  if (lic.status === "revoked") return { ok: false, reason: "revoked" };
  if (lic.status === "expired" || (lic.expires_at && new Date(lic.expires_at) <= now)) return { ok: false, reason: "expired" };
  const active = lic.activations.filter((a) => !a.deactivated_at);
  if (active.some((a) => a.domain === domain)) return { ok: true, already: true, used: active.length, max: lic.max_activations };
  if (lic.max_activations > 0 && active.length >= lic.max_activations) return { ok: false, reason: "limit_reached" };
  return { ok: true, already: false, used: active.length + 1, max: lic.max_activations };
}
