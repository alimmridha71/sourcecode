import "server-only";
import { bkash } from "@/lib/payments/bkash";
import { nagad } from "@/lib/payments/nagad";
import { sslcommerz } from "@/lib/payments/sslcommerz";
import { stripe } from "@/lib/payments/stripe";
import type { PaymentProvider, PaymentProviderId } from "@/lib/payments/types";

export const providers: Record<PaymentProviderId, PaymentProvider> = { sslcommerz, bkash, stripe, nagad };

export function getProvider(id: string): PaymentProvider | null {
  return (providers as Record<string, PaymentProvider>)[id] ?? null;
}

/** Providers that have credentials AND are switched on by the admin. */
export function availableProviders(adminToggles: Partial<Record<PaymentProviderId, boolean>>) {
  return Object.values(providers).filter((p) => p.isConfigured() && adminToggles[p.id] !== false);
}
