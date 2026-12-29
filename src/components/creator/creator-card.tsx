import Link from "next/link";
import { BadgeCheck, Heart, Package } from "lucide-react";
import type { PublicCreator } from "@/lib/data/creators";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CreatorCard({ creator }: { creator: PublicCreator }) {
  const displayName = creator.full_name || creator.username;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]">
      {/* Cover banner */}
      <div className="relative h-24 w-full bg-gradient-to-r from-amber-200 via-brand-100 to-pink-100">
        {creator.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={creator.cover_url} alt="" className="size-full object-cover" />
        ) : null}
        {creator.creator_category ? (
          <span className="absolute right-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-ink backdrop-blur-sm">
            {creator.creator_category}
          </span>
        ) : null}
      </div>

      {/* Avatar & Body */}
      <div className="relative flex flex-1 flex-col px-5 pb-5 pt-10">
        <Link
          href={`/c/${creator.username}`}
          className="absolute -top-8 left-5 grid size-16 place-items-center overflow-hidden rounded-full border-4 border-white bg-amber-100 text-xl font-extrabold text-amber-900 shadow-sm"
        >
          {creator.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={creator.avatar_url} alt={displayName} className="size-full object-cover" />
          ) : (
            displayName.charAt(0).toUpperCase()
          )}
        </Link>

        <div className="flex items-center gap-1.5">
          <Link href={`/c/${creator.username}`} className="truncate text-base font-extrabold text-ink hover:text-brand-700">
            {displayName}
          </Link>
          {creator.is_verified ? <BadgeCheck className="size-4 shrink-0 text-brand-600" aria-label="Verified creator" /> : null}
        </div>
        <p className="text-xs font-medium text-muted">@{creator.username}</p>

        <p className="mt-2.5 line-clamp-2 flex-1 text-sm text-ink-soft">
          {creator.bio || "Sharing digital products, templates, and resources with the community."}
        </p>

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1 font-medium">
            <Package className="size-3.5 text-brand-600" aria-hidden /> {creator.product_count} products
          </span>
          <span className="inline-flex items-center gap-1 font-medium">
            <Heart className="size-3.5 text-amber-500" aria-hidden /> ৳{creator.support_price} / support
          </span>
        </div>

        <Link
          href={`/c/${creator.username}`}
          className={cn(buttonVariants({ size: "sm" }), "mt-3 w-full bg-amber-400 font-bold text-ink hover:bg-amber-500")}
        >
          View Page &amp; Support
        </Link>
      </div>
    </article>
  );
}
