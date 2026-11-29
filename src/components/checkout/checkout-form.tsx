"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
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

/**
 * Incomplete orders tracker: sends name / email / phone to the server shortly after
 * the buyer stops typing, so the shop can help if they never finish paying.
 */
function useLeadCapture(enabled: boolean, plan?: string) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef("");
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const send = (root: HTMLElement) => {
    const val = (n: string) => (root.querySelector<HTMLInputElement>(`[name="${n}"]`)?.value ?? "").trim();
    const body = { name: val("customer_name"), email: val("customer_email"), phone: val("customer_phone"), plan: plan ?? "" };
    const digits = body.phone.replace(/D/g, "");
    if (digits.length < 10 && !/^[^@s]+@[^@s]+.[^@s]+$/.test(body.email)) return;
    const sig = JSON.stringify(body);
    if (sig === last.current) return;
    last.current = sig;
    void fetch("/api/checkout/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: sig, keepalive: true }).catch(() => undefined);
  };
  const schedule = (e: FormEvent<HTMLElement>, delay: number) => {
    if (!enabled) return;
    const root = e.currentTarget;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => send(root), delay);
  };
  return { onInput: (e: FormEvent<HTMLElement>) => schedule(e, 1200), onBlur: (e: FormEvent<HTMLElement>) => schedule(e, 100) };
}

export function CheckoutForm({
  methods,
  defaults,
  idempotencyKey,
  plan,
  emailLocked,
  captureNotice,
}: {
  methods: Method[];
  defaults: { name: string; email: string; phone: string; company: string; address: string; city: string; country: string };
  idempotencyKey: string;
  plan?: string;
  emailLocked: boolean;
  /** When set, contact details are saved while typing (incomplete orders tracker) and this notice is shown. */
  captureNotice?: string | null;
}) {
  const [selected, setSelected] = useState(methods[0]?.id ?? "");
  const capture = useLeadCapture(captureNotice != null, plan);
  const current = methods.find((m) => m.id === selected);
  return (
    <ActionForm action={placeOrderAction} className="space-y-6">
      {(state) => {
        const fe = state?.fieldErrors ?? {};
        return (
          <>
            <input type="hidden" name="idempotency_key" value={idempotencyKey} />
            {plan ? <input type="hidden" name="plan" value={plan} /> : null}
            <fieldset className="rounded-xl border border-line bg-white p-5" onInput={capture.onInput} onBlur={capture.onBlur}>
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
              {captureNotice ? <p className="font-bangla mt-3 text-xs text-muted">{captureNotice}</p> : null}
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

/**
 * Shown when no payment method is switched on yet: the buyer leaves a phone number
 * (saved as an incomplete-order lead) and the shop calls them to finish the sale.
 */
export function CallbackRequestForm({ plan, notice, whatsapp, defaults }: { plan?: string; notice: string; whatsapp: string; defaults: { name: string; email: string; phone: string } }) {
  const capture = useLeadCapture(true, plan);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = { name: String(fd.get("customer_name") ?? ""), email: String(fd.get("customer_email") ?? ""), phone: String(fd.get("customer_phone") ?? ""), plan: plan ?? "" };
    if (body.phone.replace(/\D/g, "").length < 10) {
      setState("error");
      return;
    }
    setState("sending");
    const res = await fetch("/api/checkout/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { ok?: boolean } | null;
    setState(data?.ok ? "done" : "error");
  }
  if (state === "done") {
    return (
      <div className="font-bangla rounded-xl border border-green-200 bg-green-50 p-5 text-sm">
        <p className="font-semibold text-success">ধন্যবাদ! আমরা শিগগিরই আপনাকে কল করে অর্ডারটি সম্পন্ন করতে সাহায্য করবো।</p>
        {whatsapp ? (
          <a href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-brand-700 underline">
            এখনই WhatsApp-এ কথা বলুন
          </a>
        ) : null}
      </div>
    );
  }
  return (
    <form onSubmit={submit} onInput={capture.onInput} onBlur={capture.onBlur} className="space-y-4 rounded-xl border border-line bg-white p-5">
      <div>
        <h2 className="font-bangla font-semibold">অর্ডার করতে আপনার নম্বর দিন</h2>
        <p className="font-bangla mt-1 text-sm text-muted">অনলাইন পেমেন্ট শিগগিরই চালু হচ্ছে। নম্বর দিলে আমরা কল করে bKash/Nagad-এ পেমেন্ট ও ডাউনলোড বুঝিয়ে দেবো।</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" name="customer_name">
          <Input id="cb_name" name="customer_name" autoComplete="name" defaultValue={defaults.name} />
        </Field>
        <Field label="Phone / WhatsApp" name="customer_phone" error={state === "error" ? ["Enter a valid phone number, e.g. 01XXXXXXXXX"] : undefined}>
          <Input id="cb_phone" name="customer_phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" defaultValue={defaults.phone} />
        </Field>
        <Field label="Email (optional)" name="customer_email" className="sm:col-span-2">
          <Input id="cb_email" name="customer_email" type="email" autoComplete="email" defaultValue={defaults.email} />
        </Field>
      </div>
      <button type="submit" disabled={state === "sending"} className="brand-gradient font-bangla h-11 w-full rounded-lg font-semibold text-white disabled:opacity-60">
        {state === "sending" ? "পাঠানো হচ্ছে…" : "কল করে অর্ডার নিন"}
      </button>
      {notice ? <p className="font-bangla text-xs text-muted">{notice}</p> : null}
    </form>
  );
}
