/**
 * Which R2 keys may ever leave the bucket, and how. The bucket itself is private
 * (no r2.dev URL, no custom domain); everything goes through the Worker.
 *
 *  images/…   public product images, served by /api/assets/* (image content types only)
 *  products/… paid source files, served ONLY by /api/files/download with a short-lived signed token
 */
function clean(key: string) {
  return key.length > 0 && key.length <= 512 && !key.includes("..") && !key.includes("\\") && !key.startsWith("/") && !/[\u0000-\u001f]/.test(key);
}

export function isPublicImageKey(key: string) {
  return clean(key) && key.startsWith("images/");
}

export function isPrivateFileKey(key: string) {
  return clean(key) && key.startsWith("products/");
}
