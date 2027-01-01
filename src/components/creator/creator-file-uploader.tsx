"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { createCreatorUploadUrlAction, registerCreatorUploadAction } from "@/actions/creator";
import { Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";

export function CreatorFileUploader({
  productId,
  kind,
  accept,
  enabled,
}: {
  productId: string;
  kind: "source" | "image";
  accept: string;
  enabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [replace, setReplace] = useState(true);
  const [asThumb, setAsThumb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const router = useRouter();

  if (!enabled) {
    return (
      <Alert tone="warning">
        Direct file uploads require Cloudflare R2 storage to be configured. You can still paste an external thumbnail URL in the form above.
      </Alert>
    );
  }

  async function upload() {
    const file = inputRef.current?.files?.[0];
    if (!file) return setMsg({ tone: "error", text: "Choose a file first." });
    setBusy(true);
    setMsg(null);
    setProgress(0);
    try {
      const req = { productId, fileName: file.name, size: file.size, kind };
      const signed = await createCreatorUploadUrlAction(req);
      if (!signed.ok) throw new Error(signed.error);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", signed.url);
        xhr.setRequestHeader("Content-Type", signed.contentType);
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
        xhr.onerror = () => reject(new Error("Network error during upload."));
        xhr.send(file);
      });
      const reg = await registerCreatorUploadAction({ ...req, key: signed.key, replaceExisting: replace, asThumbnail: asThumb });
      if (!reg.ok) throw new Error(reg.error);
      setMsg({ tone: "success", text: `${file.name} uploaded successfully.` });
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1 text-sm">
          <span className="mb-1.5 block font-medium">{kind === "source" ? "Digital Product Archive (.zip, .pdf, etc.)" : "Product Image"}</span>
          {kind !== "source" ? (
            <span className="mb-1.5 block text-xs text-muted">Recommended: 1280 × 720 px (16:9) · JPG, PNG, WebP or SVG · Under 2 MB</span>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700"
          />
        </label>
        <Button type="button" variant="outline" disabled={busy} onClick={upload}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
          {busy ? `${progress}%` : "Upload"}
        </Button>
      </div>
      {kind === "source" ? (
        <label className="inline-flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="size-3.5 accent-brand-600" />
          Replace previous active file for this product
        </label>
      ) : (
        <label className="inline-flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={asThumb} onChange={(e) => setAsThumb(e.target.checked)} className="size-3.5 accent-brand-600" />
          Set as product thumbnail
        </label>
      )}
    </div>
  );
}
