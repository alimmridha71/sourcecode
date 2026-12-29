import Link from "next/link";

export function Logo({ name, tagline, logoUrl }: { name: string; tagline?: string; logoUrl?: string | null }) {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5" aria-label={`${name} home`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-9 w-auto" />
      ) : (
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#ffdd00] text-xl font-extrabold text-[#111111]" aria-hidden>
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
