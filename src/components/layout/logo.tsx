import Link from "next/link";

export function Logo({ name, tagline, logoUrl }: { name: string; tagline?: string; logoUrl?: string | null }) {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5" aria-label={`${name} home`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-9 w-auto" />
      ) : (
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#ffdd00] text-[#111111] shadow-xs"
          aria-hidden
        >
          <svg viewBox="0 0 36 36" fill="none" className="size-7">
            <path
              d="M14.5 11.5L9.5 16L14.5 20.5"
              stroke="#111111"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M21.5 11.5L26.5 16L21.5 20.5"
              stroke="#111111"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13 24.5C15.6 26.8 20.4 26.8 23 24.5"
              stroke="#111111"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </span>
      )}
      <span className="flex flex-col leading-none">
        <span className="text-xl font-extrabold tracking-tight text-ink">{name}</span>
        {tagline ? (
          <span className="mt-1 hidden items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted sm:inline-flex">
            <span className="h-[1.5px] w-3 rounded-full bg-amber-500" aria-hidden />
            <span>Buy</span>
            <span className="text-amber-500" aria-hidden>•</span>
            <span>Download</span>
            <span className="text-amber-500" aria-hidden>•</span>
            <span>Grow</span>
            <span className="h-[1.5px] w-3 rounded-full bg-amber-500" aria-hidden />
          </span>
        ) : null}
      </span>
    </Link>
  );
}
