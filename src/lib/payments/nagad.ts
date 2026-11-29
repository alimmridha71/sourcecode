import "server-only";
import { PaymentError, type PaymentProvider } from "@/lib/payments/types";

/**
 * Nagad direct integration is intentionally DISABLED.
 *
 * Nagad's merchant API requires RSA-encrypted, signed payloads using keys issued
 * during merchant onboarding, plus IP whitelisting of the calling server. Without
 * those credentials the integration cannot be tested, and shipping an untested
 * payment path would risk mis-fulfilling orders. Nagad (and Rocket) payments are
 * available today through SSLCommerz, which supports both.
 */
export const nagad: PaymentProvider = {
  id: "nagad",
  label: "Nagad",
  description: "Nagad wallet (available via SSLCommerz)",
  currencies: ["BDT"],
  isConfigured: () => false,
  unavailableReason: "Direct Nagad API is not enabled. Customers can pay with Nagad through SSLCommerz.",
  async initiate() {
    throw new PaymentError("Nagad direct payments are not enabled", "nagad");
  },
};
