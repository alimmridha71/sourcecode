"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { youtubeEmbedUrl, youtubeThumb } from "@/lib/youtube";

export type VideoItem = { id: string; title: string; description: string | null; youtube_id: string; kind: string; product?: { title: string; slug: string } | null };

const kindLabel: Record<string, string> = { review: "Review", tutorial: "Tutorial", setup: "Setup guide" };

/** Click-to-play YouTube grid: loads the player only when clicked (fast page, no tracking until play). */
export function VideoGallery({ videos }: { videos: VideoItem[] }) {
  const [playing, setPlaying] = useState<string | null>(null);
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((v) => (
        <li key={v.id} className="overflow-hidden rounded-xl border border-line bg-white shadow-[var(--shadow-card)]">
          <div className="relative aspect-video bg-ink">
            {playing === v.id ? (
              <iframe
                src={`${youtubeEmbedUrl(v.youtube_id)}?autoplay=1&rel=0`}
                title={v.title}
                className="size-full"
                allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <button type="button" onClick={() => setPlaying(v.id)} className="group relative block size-full" aria-label={`Play ${v.title}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={youtubeThumb(v.youtube_id)} alt="" loading="lazy" className="size-full object-cover opacity-90 transition group-hover:opacity-100" />
                <span className="absolute inset-0 grid place-items-center">
                  <span className="grid size-16 place-items-center rounded-full bg-red-600 text-white shadow-lg transition group-hover:scale-110">
                    <Play className="size-7 translate-x-0.5 fill-current" aria-hidden />
                  </span>
                </span>
              </button>
            )}
          </div>
          <div className="p-4">
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{kindLabel[v.kind] ?? v.kind}</span>
            <h2 className="mt-2 font-semibold leading-snug">{v.title}</h2>
            {v.description ? <p className="mt-1 text-sm text-muted">{v.description}</p> : null}
            {v.product ? (
              <a href={`/products/${v.product.slug}`} className="mt-2 inline-block text-sm font-semibold text-brand-700 hover:underline">
                {v.product.title} →
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
