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

export const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${path}`, {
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
  await page.goto("/login");
  await page.getByLabel("Email").fill(env[`${who}_EMAIL`]);
  await page.getByLabel("Password").fill(env[`${who}_PASSWORD`]);
  await page.getByRole("button", { name: /log in|sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  sessions[who] = await page.context().cookies();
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
