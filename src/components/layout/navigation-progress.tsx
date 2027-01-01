"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function ProgressBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const barRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimers() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (hideRef.current) clearTimeout(hideRef.current);
    timerRef.current = null;
    hideRef.current = null;
  }

  function setBar(width: number, opacity: number) {
    progressRef.current = width;
    const el = barRef.current;
    if (!el) return;
    el.style.opacity = String(opacity);
    el.style.width = `${width}%`;
  }

  useEffect(() => {
    clearTimers();
    if (progressRef.current > 0) {
      setBar(100, 1);
      hideRef.current = setTimeout(() => setBar(0, 0), 220);
    }
    return clearTimers;
  }, [pathname, searchParams]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      try {
        const dest = new URL(href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;
      } catch {
        return;
      }
      clearTimers();
      setBar(22, 1);
      timerRef.current = setInterval(() => {
        const next = progressRef.current < 88 ? progressRef.current + (90 - progressRef.current) * 0.14 : progressRef.current;
        setBar(next, 1);
      }, 150);
    }

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimers();
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed left-0 right-0 top-0 z-[100] h-[3px] bg-transparent">
      <div
        ref={barRef}
        className="h-full bg-[#ffdd00] opacity-0 shadow-[0_0_8px_rgba(255,221,0,0.85)] transition-[width,opacity] duration-150 ease-out"
        style={{ width: "0%" }}
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <ProgressBarInner />
    </Suspense>
  );
}
