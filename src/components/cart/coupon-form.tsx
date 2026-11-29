"use client";

import { ActionForm } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { applyCouponAction } from "@/actions/cart";

export function CouponForm() {
  return (
    <ActionForm action={applyCouponAction}>
      <label htmlFor="coupon" className="mb-1.5 block text-sm font-medium">
        Coupon code
      </label>
      <div className="flex gap-2">
        <input id="coupon" name="code" required maxLength={40} placeholder="e.g. WELCOME10" className="h-10 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm uppercase focus:border-brand-500 focus:outline-none" />
        <SubmitButton variant="outline">Apply</SubmitButton>
      </div>
    </ActionForm>
  );
}
