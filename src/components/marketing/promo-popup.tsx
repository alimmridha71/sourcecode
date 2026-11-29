"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Copy, X } from "lucide-react";

export type PromoPopupConfig = {
  eyebrow: string;
  title: string;
  subtitle: string;
  coupon_code: string;
  discount_label: string;
  button_label: string;
  link: string;
  delay_seconds: number;
  show_again_after_days: number;
};

const KEY = "sh_promo_seen";

/** One-time (per N days) coupon popup. Accessible dialog: Esc/close button, focus moved in. */
export function PromoPopup({ cfg }: { cfg: PromoPopupConfig }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(KEY) ?? 0);
    } catch {
      /* storage blocked: still show once per page load */
    }
    if (seen && Date.now() - seen < Math.max(cfg.show_again_after_days, 0) * 86_400_000) return;
    const t = setTimeout(() => setOpen(true), Math.max(cfg.delay_seconds, 0) * 1000);
    return () => clearTimeout(t);
  }, [cfg.delay_seconds, cfg.show_again_after_days]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="promo-title">
      <button type="button" className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" aria-label="Close offer" onClick={close} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-2xl bg-white p-6 text-center shadow-2xl">
        <div className="brand-gradient pointer-events-none absolute inset-x-0 top-0 h-1.5" aria-hidden />
        <button ref={closeRef} type="button" onClick={close} className="absolute right-3 top-3 grid size-8 place-items-center rounded-full hover:bg-surface" aria-label="Close offer">
          <X className="size-4" aria-hidden />
        </button>
        {cfg.eyebrow ? <p className="text-xs font-bold uppercase tracking-widest text-brand-600">{cfg.eyebrow}</p> : null}
        <h2 id="promo-title" className="font-bangla mt-2 text-2xl font-extrabold leading-tight">
          {cfg.title}
        </h2>
        {cfg.subtitle ? <p className="font-bangla mt-2 text-sm text-muted">{cfg.subtitle}</p> : null}
        {cfg.coupon_code ? (
          <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50 p-3">
            {cfg.discount_label ? <p className="brand-gradient-text text-3xl font-extrabold">{cfg.discount_label}</p> : null}
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-dashed border-brand-200 bg-white px-3 py-2">
              <span className="font-mono text-lg font-bold tracking-wider">{cfg.coupon_code}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(cfg.coupon_code);
                  setCopied(true);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />} {copied ? "Copied" : "Copy code"}
              </button>
            </div>
          </div>
        ) : null}
        {cfg.link ? (
          <Link href={cfg.link} onClick={close} className="brand-gradient mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg font-semibold text-white">
            {cfg.button_label || "Shop now"} <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
