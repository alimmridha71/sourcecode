"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/**
 * Counts down to a REAL end time chosen by the admin. Renders nothing before
 * hydration (avoids clock mismatch) and nothing once the time has passed.
 */
export function Countdown({ endsAt, variant = "dark", onExpire }: { endsAt: string; variant?: "dark" | "light"; onExpire?: () => void }) {
  const end = new Date(endsAt).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  useEffect(() => {
    if (now !== null && now >= end) onExpire?.();
  }, [now, end, onExpire]);
  if (now === null || !Number.isFinite(end) || now >= end) return null;
  const p = parts(end - now);
  const box =
    variant === "dark"
      ? "bg-white/10 text-white ring-1 ring-white/20"
      : "bg-brand-50 text-brand-800 ring-1 ring-brand-100";
  return (
    <div className="flex items-center gap-1.5" role="timer" aria-label={`Offer ends in ${p.d} days ${p.h} hours ${p.m} minutes`}>
      {[
        [p.d, "Days"],
        [p.h, "Hours"],
        [p.m, "Min"],
        [p.s, "Sec"],
      ].map(([v, l]) => (
        <span key={l} className={`flex min-w-11 flex-col items-center rounded-md px-1.5 py-1 leading-none ${box}`}>
          <span className="text-base font-bold tabular-nums">{String(v).padStart(2, "0")}</span>
          <span className="mt-0.5 text-[9px] uppercase tracking-wide opacity-80">{l}</span>
        </span>
      ))}
    </div>
  );
}
