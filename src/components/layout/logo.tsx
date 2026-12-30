import Link from "next/link";

export function Logo({ name, logoUrl }: { name: string; tagline?: string; logoUrl?: string | null }) {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center" aria-label={`${name} home`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl || "/sourcekori-logo.jpg"}
        alt={name || "SourceKori"}
        className="h-11 w-auto rounded-lg object-contain sm:h-12"
      />
    </Link>
  );
}
