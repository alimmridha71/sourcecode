import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ENVIRONMENTS, PUBLIC_ALLOWLIST, supabaseKeyKind, supabaseRefOf } from "../../config/environments.mjs";

/**
 * Environment-separation guards of scripts/cf-build-clean.mjs. Every case below must be rejected
 * BEFORE any build starts (so these tests are fast and never touch .env files).
 * Values are fake — shaped like real keys but invalid.
 */
const dir = mkdtempSync(join(tmpdir(), "sourcehub-guard-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const fakeJwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url")}.c2lnbmF0dXJlLWZha2UtZmFrZS1mYWtl`;
const PROD = ENVIRONMENTS.production;
const STG = ENVIRONMENTS.staging;

function build(env: "production" | "staging", vars: Record<string, string>) {
  const f = join(dir, `${env}-${Math.random().toString(36).slice(2)}.env`);
  writeFileSync(f, Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n"));
  const holdBefore = readdirSync(".").filter((x) => x.startsWith(".tmp-env-hold-")).length;
  const r = spawnSync(process.execPath, ["scripts/cf-build-clean.mjs", "--env", env, "--from", f], { encoding: "utf8" });
  // Validation failures must happen before .env files are moved.
  expect(readdirSync(".").filter((x) => x.startsWith(".tmp-env-hold-")).length).toBe(holdBefore);
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
const good = (e: { supabaseRef: string; appUrls: string[] }) => ({
  NEXT_PUBLIC_SUPABASE_URL: `https://${e.supabaseRef}.supabase.co`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_FAKEFAKEFAKEFAKE",
  NEXT_PUBLIC_APP_URL: e.appUrls[0],
});

describe("key and project helpers", () => {
  it("classifies Supabase keys", () => {
    expect(supabaseKeyKind("sb_secret_abc123")).toBe("secret");
    expect(supabaseKeyKind("sb_publishable_abc123")).toBe("publishable");
    expect(supabaseKeyKind(fakeJwt("service_role"))).toBe("secret");
    expect(supabaseKeyKind(fakeJwt("anon"))).toBe("legacy-anon");
    expect(supabaseKeyKind("nonsense")).toBe("unknown");
  });
  it("reads the project ref from a Supabase URL", () => {
    expect(supabaseRefOf(`https://${PROD.supabaseRef}.supabase.co`)).toBe(PROD.supabaseRef);
    expect(supabaseRefOf("https://evil.example.com")).toBeNull();
  });
  it("environments are really separate", () => {
    expect(PROD.supabaseRef).not.toBe(STG.supabaseRef);
    expect(PROD.worker).not.toBe(STG.worker);
    expect(PROD.appUrls.some((u: string) => STG.appUrls.includes(u))).toBe(false);
    expect(PUBLIC_ALLOWLIST.every((n: string) => n.startsWith("NEXT_PUBLIC_"))).toBe(true);
  });
});

describe("cf-build-clean refuses unsafe builds", () => {
  it("production build with the STAGING database", () => {
    const r = build("production", { ...good(PROD), NEXT_PUBLIC_SUPABASE_URL: `https://${STG.supabaseRef}.supabase.co` });
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/not the production Supabase project \(it belongs to staging\)/);
  });
  it("staging build with the PRODUCTION database", () => {
    const r = build("staging", { ...good(STG), NEXT_PUBLIC_SUPABASE_URL: `https://${PROD.supabaseRef}.supabase.co` });
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/belongs to production/);
  });
  it("a secret key in the public key variable (new and legacy formats)", () => {
    for (const key of ["sb_secret_FAKEFAKEFAKE", fakeJwt("service_role")]) {
      const r = build("staging", { ...good(STG), NEXT_PUBLIC_SUPABASE_ANON_KEY: key });
      expect(r.status).toBe(2);
      expect(r.out).toMatch(/SECRET\/service-role key/);
    }
  });
  it("a variable that is not on the public allowlist", () => {
    const r = build("staging", { ...good(STG), NEXT_PUBLIC_DEBUG_TOKEN: "x" });
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/not on the public allowlist/);
  });
  it("a missing required variable", () => {
    const rest: Record<string, string> = { ...good(STG) };
    delete rest.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const r = build("staging", rest);
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/missing .*NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  });
  it("an app URL from the other environment", () => {
    const r = build("staging", { ...good(STG), NEXT_PUBLIC_APP_URL: PROD.appUrls[0] });
    expect(r.status).toBe(2);
    expect(r.out).toMatch(/not an allowed staging URL/);
  });
  it("an unknown environment", () => {
    const r = spawnSync(process.execPath, ["scripts/cf-build-clean.mjs", "--env", "prod"], { encoding: "utf8" });
    expect(r.status).toBe(2);
  });
  it("recovers .env files left behind by a build that was killed hard", () => {
    // Simulate an interrupted build: a hold folder with a (dummy) env file inside.
    const hold = mkdtempSync(".tmp-env-hold-");
    writeFileSync(join(hold, ".env.guardtest"), "DUMMY=1\n");
    try {
      const r = spawnSync(process.execPath, ["scripts/cf-build-clean.mjs", "--env", "staging", "--from", join(dir, "does-not-exist.env")], { encoding: "utf8" });
      expect(`${r.stdout}${r.stderr}`).toMatch(/recovered \.env\.guardtest from an interrupted build/);
      expect(existsSync(".env.guardtest")).toBe(true);
      expect(existsSync(hold)).toBe(false);
    } finally {
      rmSync(".env.guardtest", { force: true });
      rmSync(hold, { recursive: true, force: true });
    }
  });

  it("leaves no hold folder behind", () => {
    expect(readdirSync(".").some((x) => x.startsWith(".tmp-env-hold-"))).toBe(false);
    expect(existsSync(".env.example")).toBe(true);
  });
});
