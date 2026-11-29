"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { changePasswordAction, requestAccountDeletionAction } from "@/actions/auth";
import { createTicketAction, replyTicketAction, updateProfileAction } from "@/actions/account";

type Profile = { full_name: string | null; phone: string | null; preferred_language: string; preferred_currency: string; billing: Record<string, string | null> };

export function ProfileForm({ p, email }: { p: Profile; email: string }) {
  return (
    <ActionForm action={updateProfileAction} className="space-y-4">
      {(s) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="full_name" error={s?.fieldErrors?.full_name}>
              <Input id="full_name" name="full_name" required defaultValue={p.full_name ?? ""} />
            </Field>
            <Field label="Email" name="email" hint="Contact support to change your email.">
              <Input id="email" value={email} readOnly disabled />
            </Field>
            <Field label="Phone" name="phone" error={s?.fieldErrors?.phone}>
              <Input id="phone" name="phone" type="tel" defaultValue={p.phone ?? ""} />
            </Field>
            <Field label="Company" name="company">
              <Input id="company" name="company" defaultValue={p.billing.company ?? ""} />
            </Field>
            <Field label="Address" name="address" className="sm:col-span-2">
              <Input id="address" name="address" defaultValue={p.billing.address ?? ""} />
            </Field>
            <Field label="City" name="city">
              <Input id="city" name="city" defaultValue={p.billing.city ?? ""} />
            </Field>
            <Field label="Country" name="country">
              <Input id="country" name="country" defaultValue={p.billing.country ?? ""} />
            </Field>
            <Field label="Language" name="preferred_language">
              <Select id="preferred_language" name="preferred_language" defaultValue={p.preferred_language}>
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </Select>
            </Field>
            <Field label="Currency" name="preferred_currency">
              <Select id="preferred_currency" name="preferred_currency" defaultValue={p.preferred_currency}>
                <option value="BDT">BDT (৳)</option>
                <option value="USD">USD ($)</option>
              </Select>
            </Field>
          </div>
          <SubmitButton>Save profile</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePasswordAction} className="space-y-4" resetOnSuccess>
      <Field label="Current password" name="current">
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" name="password">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Field label="Confirm new password" name="confirm">
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
      </div>
      <SubmitButton>Change password</SubmitButton>
    </ActionForm>
  );
}

export function DeleteAccountForm() {
  return (
    <ActionForm action={requestAccountDeletionAction} className="space-y-3">
      <Field label='Type "DELETE" to request account deletion' name="confirm">
        <Input id="confirm-delete" name="confirm" autoComplete="off" required />
      </Field>
      <SubmitButton variant="danger">Request deletion</SubmitButton>
    </ActionForm>
  );
}

export function TicketForm({ orders }: { orders: { id: string; order_number: string }[] }) {
  return (
    <ActionForm action={createTicketAction} className="space-y-4">
      {(s) => (
        <>
          <Field label="Subject" name="subject" error={s?.fieldErrors?.subject}>
            <Input id="subject" name="subject" required minLength={3} maxLength={200} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Priority" name="priority">
              <Select id="priority" name="priority" defaultValue="normal">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </Field>
            <Field label="Related order (optional)" name="order_id">
              <Select id="order_id" name="order_id" defaultValue="">
                <option value="">None</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order_number}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Describe the issue" name="description" error={s?.fieldErrors?.description}>
            <Textarea id="description" name="description" required minLength={10} rows={6} />
          </Field>
          <SubmitButton>Open ticket</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ReplyForm({ ticketId }: { ticketId: string }) {
  return (
    <ActionForm action={replyTicketAction} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="ticket_id" value={ticketId} />
      <Field label="Reply" name="body">
        <Textarea id="body" name="body" required rows={4} />
      </Field>
      <SubmitButton>Send reply</SubmitButton>
    </ActionForm>
  );
}
