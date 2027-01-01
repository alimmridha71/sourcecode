"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Headphones, MessageCircle, Phone, PhoneCall, X } from "lucide-react";

type Props = {
  phone: string;
  whatsapp: string;
  hours: string;
  locale: "en" | "bn";
};

export function CallCenterWidget({ phone, whatsapp, hours, locale }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const telHref = `tel:${phone.replace(/[^+0-9]/g, "")}`;
  const waDigits = whatsapp.replace(/[^0-9]/g, "");
  const waHref = waDigits.length >= 8 ? `https://wa.me/${waDigits}` : null;
  const bn = locale === "bn";

  async function submitCallback(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/callback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: visitorPhone, topic }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? (bn ? "অনুরোধ পাঠানো যায়নি। অনুগ্রহ করে সরাসরি কল করুন।" : "Could not submit request. Please call us directly."));
      } else {
        setDone(true);
        setName("");
        setVisitorPhone("");
        setTopic("");
      }
    } catch {
      setError(bn ? "নেটওয়ার্ক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।" : "Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={bn ? "কল সেন্টার ও হেল্পলাইন" : "Call Center & Helpline"}
          className="fixed bottom-[9.5rem] right-4 z-40 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-4 text-sm font-bold text-white shadow-lg ring-2 ring-[#ffdd00] transition hover:scale-105 md:bottom-24 md:right-5"
        >
          <Headphones className="size-5 text-[#ffdd00]" aria-hidden />
          <span className="hidden sm:inline">{bn ? "কল সেন্টার" : "Call Center"}</span>
        </button>
      ) : (
        <div
          role="dialog"
          aria-label={bn ? "কল সেন্টার" : "Call Center"}
          className="fixed bottom-20 right-4 z-50 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-line bg-white shadow-2xl md:bottom-6 md:right-5"
        >
          <div className="flex items-center justify-between bg-ink px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-[#ffdd00] text-ink">
                <Headphones className="size-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-bold">{bn ? "হেল্পলাইন ও কল সেন্টার" : "Helpline & Call Center"}</p>
                {hours ? (
                  <p className="flex items-center gap-1 text-[11px] text-white/75">
                    <Clock className="size-3" aria-hidden /> {hours}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="rounded-lg p-1 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>

          <div className="space-y-4 p-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={telHref}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#ffdd00] px-3 text-xs font-bold text-ink transition hover:bg-[#f5d000]"
              >
                <Phone className="size-4" aria-hidden />
                {bn ? "সরাসরি কল করুন" : "Call Now"}
              </a>
              {waHref ? (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-3 text-xs font-bold text-white transition hover:brightness-95"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  {bn ? "WhatsApp কল/চ্যাট" : "WhatsApp Call"}
                </a>
              ) : null}
            </div>

            <p className="text-center text-xs font-medium text-muted">
              {bn ? "হেল্পলাইন নম্বর:" : "Helpline:"}{" "}
              <a href={telHref} className="font-bold text-ink hover:underline">
                {phone}
              </a>
            </p>

            <div className="border-t border-line pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink">
                <PhoneCall className="size-3.5 text-brand-600" aria-hidden />
                {bn ? "কলব্যাক রিকোয়েস্ট পাঠান (ফ্রি)" : "Request a Call Back (Free)"}
              </p>

              {done ? (
                <div className="rounded-xl bg-green-50 p-3 text-center text-xs text-green-800">
                  <CheckCircle2 className="mx-auto mb-1 size-5 text-success" aria-hidden />
                  <p className="font-semibold">
                    {bn ? "আপনার কলব্যাক রিকোয়েস্ট গ্রহণ করা হয়েছে!" : "Callback request received!"}
                  </p>
                  <p className="mt-0.5 text-[11px] opacity-85">
                    {bn ? "আমাদের টিম শীঘ্রই আপনার নম্বরে কল করবে।" : "Our team will call you shortly."}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDone(false)}
                    className="mt-2 font-bold underline"
                  >
                    {bn ? "আরেকটি রিকোয়েস্ট পাঠান" : "Send another request"}
                  </button>
                </div>
              ) : (
                <form onSubmit={submitCallback} className="space-y-2">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={bn ? "আপনার নাম" : "Your name"}
                    className="h-9 w-full rounded-lg border border-line px-3 text-xs focus:border-ink focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    value={visitorPhone}
                    onChange={(e) => setVisitorPhone(e.target.value)}
                    placeholder={bn ? "ফোন নম্বর (যেমন: 017XXXXXXXX)" : "Phone number (e.g. 017XXXXXXXX)"}
                    className="h-9 w-full rounded-lg border border-line px-3 text-xs focus:border-ink focus:outline-none"
                  />
                  <textarea
                    required
                    rows={2}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder={bn ? "কোন বিষয়ে কথা বলতে চান?" : "What do you need help with?"}
                    className="w-full rounded-lg border border-line px-3 py-2 text-xs focus:border-ink focus:outline-none"
                  />
                  {error ? <p className="text-[11px] font-medium text-danger">{error}</p> : null}
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-ink text-xs font-bold text-white transition hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {busy ? (bn ? "পাঠানো হচ্ছে..." : "Sending...") : bn ? "কলব্যাক রিকোয়েস্ট পাঠান" : "Request Call Back"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
