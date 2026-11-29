"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Countdown } from "@/components/marketing/countdown";

export type OfferBarConfig = { text: string; price_label: string; old_price_label: string; ends_at: string; button_label: string; link: string };

/** Admin-controlled promo strip above the header, with an optional real countdown. */
export function OfferBar({ cfg }: { cfg: OfferBarConfig }) {
  const [expired, setExpired] = useState(false);
  const endsAt = cfg.ends_at ? new Date(cfg.ends_at.length <= 16 ? `${cfg.ends_at}:00+06:00` : cfg.ends_at).toISOString() : "";
  if (expired) return null;
  return (
    <div className="bg-[#1a0b2e] text-white">
      <div className="container-page flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-2 sm:justify-between">
        {endsAt ? <Countdown endsAt={endsAt} onExpire={() => setExpired(true)} /> : <span />}
        <p className="flex flex-wrap items-baseline justify-center gap-x-2 text-sm font-semibold sm:text-base">
          <span>{cfg.text}</span>
          {cfg.price_label ? <span className="text-lg font-extrabold text-[#f9a8ff]">{cfg.price_label}</span> : null}
          {cfg.old_price_label ? <del className="text-xs font-normal text-white/60">{cfg.old_price_label}</del> : null}
        </p>
        {cfg.link ? (
          <Link href={cfg.link} className="brand-gradient inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-white hover:brightness-110">
            {cfg.button_label || "Learn more"} <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
