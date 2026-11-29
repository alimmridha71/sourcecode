/** File validation rules shared by upload UI and server (pure, no secrets). */

// Files sellers can attach to a product: source code, documents, e-books, design files,
// templates, fonts and media. Executables (.exe, .apk, .msi ...) are deliberately excluded:
// put them inside a ZIP.
export const SOURCE_FILE_EXTENSIONS = [
  // archives & code
  "zip", "rar", "7z", "tar", "gz", "sql", "json", "php", "js", "html", "css", "txt", "md",
  // documents & e-books
  "pdf", "epub", "mobi", "docx", "xlsx", "pptx", "csv",
  // design & graphics
  "psd", "ai", "eps", "fig", "sketch", "xd", "svg", "png", "jpg", "jpeg", "webp",
  // fonts & media
  "ttf", "otf", "woff", "woff2", "mp3", "wav", "mp4",
] as const;

/** Largest single file the Worker (R2 binding mode) accepts in one upload. */
export const MAX_BINDING_UPLOAD_BYTES = 95 * 1024 * 1024;
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "gif", "svg"] as const;
export const ATTACHMENT_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "pdf", "txt", "zip"] as const;

export const MAX_SOURCE_FILE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB (direct-to-R2 presigned upload)
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  pdf: "application/pdf",
  sql: "application/sql",
  json: "application/json",
  php: "text/plain",
  js: "text/javascript",
  html: "text/html",
  css: "text/css",
  txt: "text/plain",
  md: "text/markdown",
  tar: "application/x-tar",
  gz: "application/gzip",
  epub: "application/epub+zip",
  mobi: "application/x-mobipocket-ebook",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  psd: "image/vnd.adobe.photoshop",
  ai: "application/postscript",
  eps: "application/postscript",
  fig: "application/octet-stream",
  sketch: "application/octet-stream",
  xd: "application/octet-stream",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  mp4: "video/mp4",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
};

export type UploadKind = "source" | "image" | "attachment";

export function fileExtension(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

/** Safe storage name: strips paths and unusual characters. */
export function sanitizeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+/, "").slice(0, 120) || "file";
}

export type FileValidation = { ok: true; ext: string; mime: string } | { ok: false; error: string };

export function validateUpload(kind: UploadKind, name: string, size: number): FileValidation {
  const ext = fileExtension(name);
  const allowed: readonly string[] = kind === "source" ? SOURCE_FILE_EXTENSIONS : kind === "image" ? IMAGE_EXTENSIONS : ATTACHMENT_EXTENSIONS;
  const max = kind === "source" ? MAX_SOURCE_FILE_BYTES : kind === "image" ? MAX_IMAGE_BYTES : MAX_ATTACHMENT_BYTES;
  if (!ext || !allowed.includes(ext)) return { ok: false, error: `File type .${ext || "?"} is not allowed.` };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: "File is empty." };
  if (size > max) return { ok: false, error: `File is too large (max ${Math.round(max / 1024 / 1024)} MB).` };
  return { ok: true, ext, mime: MIME_BY_EXT[ext] ?? "application/octet-stream" };
}

/** Basic magic-byte sniffing for archives and images to catch renamed files. */
export function sniffMatchesExtension(ext: string, head: Uint8Array) {
  const hex = Array.from(head.slice(0, 8)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const checks: Record<string, (h: string) => boolean> = {
    zip: (h) => h.startsWith("504b0304") || h.startsWith("504b0506"),
    rar: (h) => h.startsWith("526172211a07"),
    "7z": (h) => h.startsWith("377abcaf271c"),
    pdf: (h) => h.startsWith("25504446"),
    png: (h) => h.startsWith("89504e47"),
    jpg: (h) => h.startsWith("ffd8ff"),
    jpeg: (h) => h.startsWith("ffd8ff"),
    gif: (h) => h.startsWith("47494638"),
    webp: (h) => h.startsWith("52494646"),
    gz: (h) => h.startsWith("1f8b"),
    // Office documents and e-books are ZIP containers.
    docx: (h) => h.startsWith("504b0304"),
    xlsx: (h) => h.startsWith("504b0304"),
    pptx: (h) => h.startsWith("504b0304"),
    epub: (h) => h.startsWith("504b0304"),
    psd: (h) => h.startsWith("38425053"),
    mp4: (h) => h.slice(8, 16) === "66747970",
    woff2: (h) => h.startsWith("774f4632"),
    woff: (h) => h.startsWith("774f4646"),
  };
  const check = checks[ext];
  return check ? check(hex) : true;
}
