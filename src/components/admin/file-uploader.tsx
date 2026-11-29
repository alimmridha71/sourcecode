"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { createUploadUrlAction, registerUploadAction } from "@/actions/admin/uploads";
import { Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";

/**
 * Two-step upload: the server validates and signs a PUT URL, the browser uploads
 * straight to R2, then the server verifies the object (size + magic bytes) and records it.
 */
export function FileUploader({
  productId,
  kind,
  versions,
  accept,
  enabled,
  disabledReason,
}: {
  productId: string;
  kind: "source" | "image";
  versions?: { id: string; version: string; is_current: boolean }[];
  accept: string;
  enabled: boolean;
  disabledReason?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [versionId, setVersionId] = useState(versions?.find((v) => v.is_current)?.id ?? "");
  const [replace, setReplace] = useState(true);
  const [asThumb, setAsThumb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const router = useRouter();

  if (!enabled) return <Alert tone="warning">{disabledReason ?? "Uploads are disabled until Cloudflare R2 is configured."}</Alert>;

  async function upload() {
    const file = inputRef.current?.files?.[0];
    if (!file) return setMsg({ tone: "error", text: "Choose a file first." });
    setBusy(true);
    setMsg(null);
    setProgress(0);
    try {
      const req = { productId, fileName: file.name, size: file.size, kind, versionId: versionId || null };
      const signed = await createUploadUrlAction(req);
      if (!signed.ok) throw new Error(signed.error);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", signed.url);
        xhr.setRequestHeader("Content-Type", signed.contentType);
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
        xhr.onerror = () => reject(new Error("Network error during upload (check the bucket CORS policy)."));
        xhr.send(file);
      });
      const reg = await registerUploadAction({ ...req, key: signed.key, replaceExisting: replace, asThumbnail: asThumb });
      if (!reg.ok) throw new Error(reg.error);
      setMsg({ tone: "success", text: `${file.name} uploaded.` });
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
          <span className="mb-1.5 block font-medium">{kind === "source" ? "Source file" : "Image"}</span>
          <input ref={inputRef} type="file" accept={accept} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
        </label>
        {kind === "source" && versions?.length ? (
          <label className="text-sm">
            <span className="mb-1.5 block font-medium">Version</span>
            <select value={versionId} onChange={(e) => setVersionId(e.target.value)} className="h-10 rounded-lg border border-line px-2">
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version}
                  {v.is_current ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="button" onClick={upload} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />} {busy ? `${progress}%` : "Upload"}
        </Button>
      </div>
      {kind === "source" ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="accent-brand-600" /> Replace the active file for this version (previous files are kept, inactive)
        </label>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={asThumb} onChange={(e) => setAsThumb(e.target.checked)} className="accent-brand-600" /> Use as main thumbnail
        </label>
      )}
    </div>
  );
}
