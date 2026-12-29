"use client";

import { useActionState, useState } from "react";
import { Wallet } from "lucide-react";
import { requestCreatorPayoutAction } from "@/actions/creator";
import { Field, Input, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";

export function PayoutRequestForm({
  availableBalance,
  minPayoutBdt,
}: {
  availableBalance: number;
  minPayoutBdt: number;
}) {
  const [state, action] = useActionState(requestCreatorPayoutAction, null);
  const [method, setMethod] = useState<"bkash" | "nagad" | "rocket" | "bank">("bkash");
  const canWithdraw = availableBalance >= minPayoutBdt;

  return (
    <form action={action} className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Wallet className="size-5 text-brand-600" aria-hidden /> Request Withdrawal
        </h2>
        <span className="text-xs font-semibold text-muted">Minimum: ৳{minPayoutBdt}</span>
      </div>

      {state?.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state?.ok ? <Alert tone="success">{state.message}</Alert> : null}
      {!canWithdraw ? (
        <Alert tone="info">
          You need at least ৳{minPayoutBdt} available balance to request a payout. Current available balance: ৳{availableBalance.toFixed(0)}.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Payout Method" name="method" error={state?.fieldErrors?.method}>
          <Select name="method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
            <option value="bkash">bKash (Personal / Agent)</option>
            <option value="nagad">Nagad</option>
            <option value="rocket">Rocket</option>
            <option value="bank">Bank Transfer</option>
          </Select>
        </Field>
        <Field label="Amount (BDT ৳)" name="amount" error={state?.fieldErrors?.amount}>
          <Input
            name="amount"
            type="number"
            min={minPayoutBdt}
            max={Math.max(minPayoutBdt, Math.floor(availableBalance))}
            step="1"
            defaultValue={canWithdraw ? Math.floor(availableBalance) : minPayoutBdt}
            disabled={!canWithdraw}
            required
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={method === "bank" ? "Bank Account Number" : "Mobile Wallet Number"}
          name="account_number"
          error={state?.fieldErrors?.account_number}
        >
          <Input
            name="account_number"
            placeholder={method === "bank" ? "Account number" : "01XXXXXXXXX"}
            disabled={!canWithdraw}
            required
          />
        </Field>
        <Field label="Account Holder Name (optional)" name="account_name">
          <Input name="account_name" placeholder="Full name" disabled={!canWithdraw} />
        </Field>
      </div>

      {method === "bank" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bank Name" name="bank_name">
            <Input name="bank_name" placeholder="e.g. Dutch-Bangla Bank" disabled={!canWithdraw} />
          </Field>
          <Field label="Branch Name" name="branch_name">
            <Input name="branch_name" placeholder="e.g. Banani Branch" disabled={!canWithdraw} />
          </Field>
        </div>
      ) : null}

      <div className="flex justify-end">
        <SubmitButton disabled={!canWithdraw} className="bg-amber-400 text-ink hover:bg-amber-500">
          Submit Withdrawal Request
        </SubmitButton>
      </div>
    </form>
  );
}
