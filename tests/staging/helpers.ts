import type { Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

/** Staging-only helpers. Values come from the git-ignored .env.staging (never production). */
export const env: Record<string, string> = {};
if (existsSync(".env.staging")) {
  for (const line of readFileSync(".env.staging", "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0 && !line.startsWith("#")) env[line.slice(0, i)] = line.slice(i + 1);
  }
}
export const isStaging = Boolean(env.SUPABASE_STAGING_PROJECT_REF && env.NEXT_PUBLIC_SUPABASE_URL?.includes(env.SUPABASE_STAGING_PROJECT_REF));

/** fetch with up to 3 attempts on connection-level failures only (HTTP error statuses are returned as-is). */
async function fetchRetry(url: string, init: RequestInit) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, init);
    } catch (e) {
      if (attempt >= 3) throw e;
      console.warn(`[staging] network error talking to Supabase (${String((e as Error).cause ?? e)}), retrying`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

export const rest = (path: string, init: RequestInit = {}) =>
  fetchRetry(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) },
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

type Who = "STAGING_ADMIN" | "STAGING_CUSTOMER" | "STAGING_CUSTOMER2";
const sessions: Partial<Record<Who, Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>>> = {};

/** Logs in once per account and reuses the session (the login rate limit is real on staging). */
export async function login(page: Page, who: Who) {
  await page.context().clearCookies();
  const saved = sessions[who];
  if (saved) {
    await page.context().addCookies(saved);
    return;
  }
  // A Cloudflare CPU-limit response (Error 1102) to the login server action makes the client show the app's
  // error boundary ("An unexpected error occurred"). That is infrastructure, not a login failure, so it is
  // retried (max 3 attempts, each one logged). A real login error (wrong password, rate limit) fails at once.
  for (let attempt = 1; ; attempt++) {
    await page.goto("/login");
    if (await isCloudflareLimitPage(page)) {
      if (attempt >= 3) throw new Error(`login page kept returning Cloudflare Error 1102 (${attempt} attempts)`);
      console.warn(`[staging] ${who} login: /login returned Cloudflare 1102, retrying (attempt ${attempt})`);
      await page.waitForTimeout(3000);
      continue;
    }
    await page.getByLabel("Email").fill(env[`${who}_EMAIL`]);
    await page.getByLabel("Password").fill(env[`${who}_PASSWORD`]);
    await page.getByRole("button", { name: /log in|sign in/i }).click();
    const outcome = await Promise.race([
      page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 45_000 }).then(() => "ok" as const),
      page.getByText("An unexpected error occurred").waitFor({ timeout: 45_000 }).then(() => "infra" as const),
    ]);
    if (outcome === "ok") break;
    if (attempt >= 3) throw new Error(`login kept failing with the error boundary (${attempt} attempts) — check wrangler tail for exceededCpu`);
    console.warn(`[staging] ${who} login: server action response was not valid (Cloudflare CPU limit), retrying (attempt ${attempt})`);
    await page.waitForTimeout(3000);
  }
  sessions[who] = await page.context().cookies();
}

/** True when Cloudflare served its "Worker exceeded resource limits" page instead of the app. */
export async function isCloudflareLimitPage(page: Page) {
  return (await page.getByRole("heading", { name: /Worker exceeded resource limits/i }).count()) > 0;
}

/** Collects CSP violations and page errors. */
export function watchCsp(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  return problems;
}
