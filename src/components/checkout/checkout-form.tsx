"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, Smartphone } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { placeOrderAction } from "@/actions/checkout";

type Method = {
  id: string;
  label: string;
  description: string;
  currency: "BDT" | "USD";
  totalLabel: string;
  manual?: { wallet: string; number: string; accountType: "personal" | "merchant"; instructions: string; verifyHours: number };
};

function ManualPayPanel({ m, total, fe }: { m: NonNullable<Method["manual"]>; total: string; fe: Record<string, string[] | undefined> }) {
  const [copied, setCopied] = useState(false);
  const how = m.accountType === "merchant" ? "Payment" : "Send Money";
  return (
    <div className="mt-3 rounded-lg border border-brand-100 bg-brand-50 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-brand-800">
        <Smartphone className="size-4" aria-hidden /> How to pay with {m.wallet}
      </p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-soft">
        <li>
          Open your {m.wallet} app → <b>{how}</b>
        </li>
        <li className="flex flex-wrap items-center gap-2">
          Number ({m.accountType}): <b className="font-mono text-base text-ink">{m.number}</b>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded border border-brand-200 bg-white px-2 py-0.5 text-xs font-semibold"
            onClick={() => {
              void navigator.clipboard?.writeText(m.number);
              setCopied(true);
            }}
          >
            <Copy className="size-3" aria-hidden /> {copied ? "Copied" : "Copy"}
          </button>
        </li>
        <li>
          Amount: <b className="text-ink">{total}</b> (exact amount)
        </li>
        <li>Enter the number you paid from and the TrxID from the confirmation SMS below.</li>
      </ol>
      {m.instructions ? <p className="mt-2 text-xs text-muted">{m.instructions}</p> : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label={`Your ${m.wallet} number`} name="sender_number" error={fe.sender_number}>
          <Input id="sender_number" name="sender_number" inputMode="tel" placeholder="01XXXXXXXXX" required autoComplete="tel" />
        </Field>
        <Field label="Transaction ID (TrxID)" name="trx_id" error={fe.trx_id}>
          <Input id="trx_id" name="trx_id" placeholder="e.g. 9C7A6B5D4E" required className="font-mono uppercase" autoComplete="off" />
        </Field>
      </div>
      <p className="mt-2 text-xs text-muted">Your order is confirmed after we check the payment — usually within {m.verifyHours} hours. Downloads appear in My Downloads as soon as it&apos;s confirmed.</p>
    </div>
  );
}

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
  const [selected, setSelected] = useState(methods[0]?.id ?? "");
  const current = methods.find((m) => m.id === selected);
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
                    <input
                      type="radio"
                      name="payment_method"
                      value={m.id}
                      defaultChecked={i === 0}
                      onChange={() => setSelected(m.id)}
                      required
                      className="mt-1 accent-brand-600"
                    />
                    <span className="flex-1">
                      <span className="block font-semibold">{m.label}</span>
                      <span className="block text-sm text-muted">{m.description}</span>
                    </span>
                    <span className="text-sm font-semibold">{m.totalLabel}</span>
                  </label>
                ))}
              </div>
              {current?.manual ? <ManualPayPanel m={current.manual} total={current.totalLabel} fe={fe} /> : null}
            </fieldset>

            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="accept_terms" required className="mt-0.5 accent-brand-600" />
              <span>
                I agree to the <Link href="/pages/terms" className="text-brand-700 underline" target="_blank">terms</Link>, the product licenses and the{" "}
                <Link href="/pages/refund-policy" className="text-brand-700 underline" target="_blank">refund policy</Link>.
              </span>
            </label>
            {fe.accept_terms ? <p className="-mt-4 text-xs text-danger">{fe.accept_terms[0]}</p> : null}

            <SubmitButton size="lg" className="w-full" pendingText={current?.manual ? "Submitting…" : "Redirecting to payment…"}>
              {current?.manual ? "Submit payment details" : <>Place order &amp; pay</>}
            </SubmitButton>
            <p className="text-center text-xs text-muted">
              {current?.manual
                ? "We'll check the payment in our account and confirm your order. You'll get your downloads as soon as it's verified."
                : "You'll be redirected to the secure payment page. Your order is confirmed only after the payment provider verifies the payment."}
            </p>
          </>
        );
      }}
    </ActionForm>
  );
}
