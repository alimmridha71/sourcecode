import { Download } from "lucide-react";

/** Plain POST form → /api/downloads, which authorises server-side and redirects to a signed URL. */
export function DownloadButton({ productId, versions, label = "Download" }: { productId: string; versions?: { id: string; version: string; is_current: boolean }[]; label?: string }) {
  const hasOld = (versions?.length ?? 0) > 1;
  return (
    <form action="/api/downloads" method="post" className="flex items-center gap-2">
      <input type="hidden" name="productId" value={productId} />
      {hasOld ? (
        <>
          <label htmlFor={`v-${productId}`} className="sr-only">
            Version
          </label>
          <select id={`v-${productId}`} name="versionId" className="h-9 rounded-lg border border-line px-2 text-xs" defaultValue="">
            <option value="">Latest</option>
            {versions!.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.version}
                {v.is_current ? " (current)" : ""}
              </option>
            ))}
          </select>
        </>
      ) : null}
      <button className="brand-gradient inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white hover:brightness-95">
        <Download className="size-3.5" aria-hidden /> {label}
      </button>
    </form>
  );
}
