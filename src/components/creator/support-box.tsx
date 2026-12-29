"use client";

import { useActionState, useState } from "react";
import { Heart, Sparkles } from "lucide-react";
import { createSupportCheckoutAction } from "@/actions/creator";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";

export function CreatorSupportBox({
  creatorId,
  creatorName,
  supportPrice,
  paymentMethods,
  defaultName,
  defaultEmail,
  defaultPhone,
}: {
  creatorId: string;
  creatorName: string;
  supportPrice: number;
  paymentMethods: { id: string; label: string }[];
  defaultName?: string;
  defaultEmail?: string;
  defaultPhone?: string;
}) {
  const [state, action] = useActionState(createSupportCheckoutAction, null);
  const [units, setUnits] = useState(1);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const total = Math.round(supportPrice * units);

  return (
    <form action={action} className="rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
      <input type="hidden" name="creator_id" value={creatorId} />
      <input type="hidden" name="units" value={units} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />

      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-700">
          <Heart className="size-5 fill-amber-500 text-amber-500" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-extrabold text-ink">Support {creatorName}</h2>
          <p className="text-xs text-muted">৳{supportPrice} per support</p>
        </div>
      </div>

      {state?.error ? <Alert tone="error" className="mt-4">{state.error}</Alert> : null}

      {/* Unit selector pills like SupportKori / BuyMeACoffee */}
      <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
        <span className="text-sm font-bold text-amber-900">৳{supportPrice} ×</span>
        <div className="flex items-center gap-1.5">
          {[1, 3, 5, 10].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setUnits(n)}
              className={cn(
                "grid size-9 place-items-center rounded-full text-sm font-bold transition",
                units === n ? "bg-amber-400 text-ink shadow-sm" : "bg-white text-ink hover:bg-amber-100",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <Field label="Your Name" name="supporter_name" error={state?.fieldErrors?.supporter_name}>
          <Input name="supporter_name" defaultValue={defaultName ?? ""} placeholder="Name or @handle" required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email" name="supporter_email" error={state?.fieldErrors?.supporter_email}>
            <Input name="supporter_email" type="email" defaultValue={defaultEmail ?? ""} placeholder="you@example.com" required />
          </Field>
          <Field label="Phone" name="supporter_phone" error={state?.fieldErrors?.supporter_phone}>
            <Input name="supporter_phone" defaultValue={defaultPhone ?? ""} placeholder="01XXXXXXXXX" required />
          </Field>
        </div>
        <Field label="Say something nice (optional)" name="supporter_message">
          <Textarea name="supporter_message" rows={2} placeholder="Love your work! Keep building..." />
        </Field>
        <Field label="Payment Method" name="payment_method">
          <Select name="payment_method" defaultValue={paymentMethods[0]?.id ?? "bkash"}>
            {paymentMethods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <SubmitButton
        disabled={paymentMethods.length === 0}
        className="mt-5 h-11 w-full bg-amber-400 text-base font-bold text-ink hover:bg-amber-500"
      >
        <Sparkles className="size-4" aria-hidden />
        Support ৳{total}
      </SubmitButton>
      {paymentMethods.length === 0 ? (
        <p className="mt-2 text-center text-xs text-muted">No payment gateway is configured yet.</p>
      ) : null}
    </form>
  );
}
