import Link from "next/link";

export function Logo({ name, tagline, logoUrl }: { name: string; tagline?: string; logoUrl?: string | null }) {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5" aria-label={`${name} home`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-9 w-auto" />
      ) : (
        <span className="brand-gradient grid h-9 w-8 place-items-center rounded-[9px_2px_9px_2px] text-xl font-extrabold text-white" aria-hidden>
          {name.charAt(0)}
        </span>
      )}
      <span className="flex flex-col leading-none">
        <span className="text-xl font-extrabold tracking-tight text-ink">{name}</span>
        {tagline ? <span className="mt-0.5 hidden text-[11px] text-muted sm:block">{tagline}</span> : null}
      </span>
    </Link>
  );
}
