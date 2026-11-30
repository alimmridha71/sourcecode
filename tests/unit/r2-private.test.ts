import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isPrivateFileKey, isPublicImageKey } from "@/lib/cloudflare/asset-policy";
import { signToken } from "@/lib/security/signed-token";

/**
 * Private bucket access rules. The real bucket is mocked here; the live check
 * (wrangler: "Public access via the r2.dev URL is disabled", no custom domains)
 * is recorded in docs/SECURITY_CHECKLIST.md.
 */
const objects: Record<string, { type: string; body: string }> = {
  "images/products/p1/cover.jpg": { type: "image/jpeg", body: "jpg" },
  "images/oops.zip": { type: "application/zip", body: "zip" },
  "products/p1/v1/source.zip": { type: "application/zip", body: "SECRET SOURCE" },
};
const bucket = {
  get: vi.fn(async (key: string) => {
    const o = objects[key];
    return o ? { key, size: o.body.length, httpMetadata: { contentType: o.type }, body: new Blob([o.body]).stream(), arrayBuffer: async () => new ArrayBuffer(0) } : null;
  }),
  head: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
};
const SECRET = "file-url-secret-for-tests-0123456789";
vi.mock("@/lib/cloudflare/binding", () => ({ filesBucket: () => bucket, fileUrlSecret: () => SECRET }));

const assets = await import("@/app/api/assets/[...path]/route");
const download = await import("@/app/api/files/download/route");

const getAsset = (path: string[]) => assets.GET(new NextRequest(`https://shop.test/api/assets/${path.join("/")}`), { params: Promise.resolve({ path }) });
const getDownload = (t: string) => download.GET(new NextRequest(`https://shop.test/api/files/download?t=${encodeURIComponent(t)}`));

beforeEach(() => bucket.get.mockClear());

describe("key policy", () => {
  it("only images/ is public and only products/ is downloadable", () => {
    expect(isPublicImageKey("images/a.png")).toBe(true);
    expect(isPublicImageKey("products/a.zip")).toBe(false);
    expect(isPublicImageKey("images/../products/a.zip")).toBe(false);
    expect(isPublicImageKey("/images/a.png")).toBe(false);
    expect(isPrivateFileKey("products/p/v/a.zip")).toBe(true);
    expect(isPrivateFileKey("images/a.png")).toBe(false);
    expect(isPrivateFileKey("products/../images/a.png")).toBe(false);
  });
});

describe("public image route never exposes source files", () => {
  it("serves product images", async () => {
    const res = await getAsset(["images", "products", "p1", "cover.jpg"]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });
  it("refuses private keys without touching the bucket", async () => {
    for (const path of [["products", "p1", "v1", "source.zip"], ["images", "..", "products", "p1", "v1", "source.zip"], ["images%2F..%2Fproducts", "p1", "v1", "source.zip"]]) {
      const res = await getAsset(path);
      expect(res.status).toBe(404);
    }
    expect(bucket.get).not.toHaveBeenCalledWith("products/p1/v1/source.zip");
  });
  it("refuses non-image files even under images/", async () => {
    expect((await getAsset(["images", "oops.zip"])).status).toBe(404);
  });
});

describe("source downloads need a valid, unexpired signed token", () => {
  it("rejects missing, forged and expired tokens", async () => {
    expect((await getDownload("")).status).toBe(403);
    const forged = await signToken({ k: "products/p1/v1/source.zip", n: "source.zip" }, "wrong-secret", 60);
    expect((await getDownload(forged)).status).toBe(403);
    const expired = await signToken({ k: "products/p1/v1/source.zip", n: "source.zip" }, SECRET, -10);
    expect((await getDownload(expired)).status).toBe(403);
    expect(bucket.get).not.toHaveBeenCalled();
  });
  it("a token can never be used to read images/ or escape products/", async () => {
    for (const k of ["images/products/p1/cover.jpg", "products/../images/products/p1/cover.jpg"]) {
      const t = await signToken({ k, n: "x" }, SECRET, 60);
      expect((await getDownload(t)).status).toBe(403);
    }
  });
  it("a valid token streams the file as an attachment, never cached", async () => {
    const t = await signToken({ k: "products/p1/v1/source.zip", n: "source.zip" }, SECRET, 60);
    const res = await getDownload(t);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.text()).toBe("SECRET SOURCE");
  });
});
