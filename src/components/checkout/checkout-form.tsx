"use client";

import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { placeOrderAction } from "@/actions/checkout";

type Method = { id: string; label: string; description: string; currency: "BDT" | "USD"; totalLabel: string };

export function CheckoutForm({
  methods,
  defaults,
  idempotencyKey,
  plan,
  emailLocked,
}: {
  methods: Method[];
  defaults: { name: string; email: string; phone: string; company: string; address: string; city: string; country: string };
  idempotencyKey: string;
  plan?: string;
  emailLocked: boolean;
}) {
  return (
    <ActionForm action={placeOrderAction} className="space-y-6">
      {(state) => {
        const fe = state?.fieldErrors ?? {};
        return (
          <>
            <input type="hidden" name="idempotency_key" value={idempotencyKey} />
            {plan ? <input type="hidden" name="plan" value={plan} /> : null}
            <fieldset className="rounded-xl border border-line bg-white p-5">
              <legend className="px-1 font-semibold">Your details</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" name="customer_name" error={fe.customer_name}>
                  <Input id="customer_name" name="customer_name" required autoComplete="name" defaultValue={defaults.name} />
                </Field>
                <Field label="Email" name="customer_email" error={fe.customer_email} hint={emailLocked ? "Your account email" : "Your receipt and download access are sent here"}>
                  <Input id="customer_email" name="customer_email" type="email" required autoComplete="email" defaultValue={defaults.email} readOnly={emailLocked} />
                </Field>
                <Field label="Phone" name="customer_phone" error={fe.customer_phone}>
                  <Input id="customer_phone" name="customer_phone" type="tel" required autoComplete="tel" placeholder="+8801XXXXXXXXX" defaultValue={defaults.phone} />
                </Field>
                <Field label="Company (optional)" name="company">
                  <Input id="company" name="company" autoComplete="organization" defaultValue={defaults.company} />
                </Field>
                <Field label="Billing address (optional)" name="address" className="sm:col-span-2">
                  <Input id="address" name="address" autoComplete="street-address" defaultValue={defaults.address} />
                </Field>
                <Field label="City" name="city">
                  <Input id="city" name="city" autoComplete="address-level2" defaultValue={defaults.city} />
                </Field>
                <Field label="Country" name="country">
                  <Input id="country" name="country" autoComplete="country-name" defaultValue={defaults.country || "Bangladesh"} />
                </Field>
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-line bg-white p-5">
              <legend className="px-1 font-semibold">Payment method</legend>
              {fe.payment_method ? <p className="mb-2 text-xs text-danger">{fe.payment_method[0]}</p> : null}
              <div className="space-y-2">
                {methods.map((m, i) => (
                  <label key={m.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                    <input type="radio" name="payment_method" value={m.id} defaultChecked={i === 0} required className="mt-1 accent-brand-600" />
                    <span className="flex-1">
                      <span className="block font-semibold">{m.label}</span>
                      <span className="block text-sm text-muted">{m.description}</span>
                    </span>
                    <span className="text-sm font-semibold">{m.totalLabel}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="accept_terms" required className="mt-0.5 accent-brand-600" />
              <span>
                I agree to the <Link href="/pages/terms" className="text-brand-700 underline" target="_blank">terms</Link>, the product licenses and the{" "}
                <Link href="/pages/refund-policy" className="text-brand-700 underline" target="_blank">refund policy</Link>.
              </span>
            </label>
            {fe.accept_terms ? <p className="-mt-4 text-xs text-danger">{fe.accept_terms[0]}</p> : null}

            <SubmitButton size="lg" className="w-full" pendingText="Redirecting to payment…">
              Place order &amp; pay
            </SubmitButton>
            <p className="text-center text-xs text-muted">You&apos;ll be redirected to the secure payment page. Your order is confirmed only after the payment provider verifies the payment.</p>
          </>
        );
      }}
    </ActionForm>
  );
}
