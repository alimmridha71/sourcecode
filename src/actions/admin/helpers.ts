import "server-only";
import { AuthError, assertAdmin, assertSuperAdmin, type SessionUser } from "@/lib/auth/session";
import type { ActionState } from "@/lib/validation/schemas";

/** Wraps an admin server action: verifies the admin role server-side and normalises errors. */
export function adminAction(fn: (admin: SessionUser, fd: FormData) => Promise<ActionState | void>, opts: { superAdmin?: boolean } = {}) {
  return async (_prev: ActionState, fd: FormData): Promise<ActionState> => {
    let admin: SessionUser;
    try {
      admin = opts.superAdmin ? await assertSuperAdmin() : await assertAdmin();
    } catch (e) {
      if (e instanceof AuthError) return { error: e.code === "forbidden" ? "You don't have permission to do that." : "Please log in again." };
      throw e;
    }
    try {
      return (await fn(admin, fd)) ?? { ok: true, message: "Saved." };
    } catch (e) {
      // Re-throw Next.js redirect/notFound control-flow errors.
      if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
      console.error("admin action failed", e);
      return { error: e instanceof Error ? e.message : "Something went wrong." };
    }
  };
}

/** Same as adminAction but for plain <form action> usage without state. */
export function adminFormAction(fn: (admin: SessionUser, fd: FormData) => Promise<void>, opts: { superAdmin?: boolean } = {}) {
  return async (fd: FormData) => {
    const admin = opts.superAdmin ? await assertSuperAdmin() : await assertAdmin();
    await fn(admin, fd);
  };
}

export function str(fd: FormData, key: string) {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function uuid(fd: FormData, key: string) {
  const v = str(fd, key);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw new Error(`Invalid ${key}`);
  return v;
}

export function dbError(error: { message: string; code?: string } | null, fallback = "Database error") {
  if (!error) return null;
  if (error.code === "23505") return "That value is already in use (must be unique).";
  if (error.code === "23503") return "This record is referenced by other data and can't be changed that way.";
  if (error.code === "23514") return "A value is out of the allowed range.";
  return `${fallback}: ${error.message}`;
}
