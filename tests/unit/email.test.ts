import { beforeEach, describe, expect, it, vi } from "vitest";
import { signSvix, statusForEvent, verifySvix } from "@/lib/email/webhook";

/**
 * Email layer. Sender validation and webhook signatures are pure (real code, no mocks).
 * The "MOCK" block simulates the database and Resend to test exactly-once sending and retries;
 * real delivery is tested on staging (tests/staging/email.staging.test.ts).
 */
describe("Resend webhook signatures (Svix scheme)", () => {
  const secret = `whsec_${Buffer.from("super-secret-signing-key-for-tests").toString("base64")}`;
  const body = JSON.stringify({ type: "email.delivered", data: { email_id: "e1" } });
  const now = 1_800_000_000;

  it("accepts a correct signature (also among several)", async () => {
    const sig = await signSvix(secret, "msg_1", String(now), body);
    expect(await verifySvix(secret, { id: "msg_1", timestamp: String(now), signature: `v1,${sig}` }, body, now)).toBe(true);
    expect(await verifySvix(secret, { id: "msg_1", timestamp: String(now), signature: `v1,AAAA v1,${sig}` }, body, now)).toBe(true);
  });
  it("rejects tampered body, wrong secret, missing headers and old timestamps (replay)", async () => {
    const sig = await signSvix(secret, "msg_1", String(now), body);
    const h = { id: "msg_1", timestamp: String(now), signature: `v1,${sig}` };
    expect(await verifySvix(secret, h, body.replace("e1", "e2"), now)).toBe(false);
    expect(await verifySvix(`whsec_${Buffer.from("other").toString("base64")}`, h, body, now)).toBe(false);
    expect(await verifySvix(secret, { ...h, signature: null }, body, now)).toBe(false);
    expect(await verifySvix(undefined, h, body, now)).toBe(false);
    expect(await verifySvix(secret, h, body, now + 301)).toBe(false);
  });
  it("maps event types", () => {
    expect(statusForEvent("email.delivered")).toBe("delivered");
    expect(statusForEvent("email.bounced")).toBe("bounced");
    expect(statusForEvent("email.complained")).toBe("complained");
    expect(statusForEvent("email.opened")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
const env: Record<string, string | undefined> = {};
vi.mock("@/lib/env", () => ({ getServerEnv: () => env, integrationStatus: () => ({ email: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM) }) }));
vi.mock("@/lib/data/settings", () => ({ getSettings: async () => ({ brand: { name: "SourceHub" } }) }));
const sent: { to: string; subject: string; key?: string }[] = [];
let failNext = 0;
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (msg: { to: string; subject: string }, opts?: { idempotencyKey?: string }) => {
        if (failNext > 0) {
          failNext--;
          return { data: null, error: { message: "temporary failure" } };
        }
        sent.push({ to: msg.to, subject: msg.subject, key: opts?.idempotencyKey });
        return { data: { id: `re_${sent.length}` }, error: null };
      },
    };
  },
}));
/** Minimal email_logs table with the unique dedupe_key rule from migration 9. */
type Row = { id: string; to_email: string; status: string; attempts: number; dedupe_key: string | null; template: string; payload: unknown; error?: string | null };
const table: Row[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: (v: Omit<Row, "id" | "attempts">) => ({
        select: () => ({
          single: async () => {
            if (v.dedupe_key && table.some((r) => r.dedupe_key === v.dedupe_key)) return { data: null, error: { code: "23505", message: "duplicate" } };
            const row: Row = { ...v, id: `log_${table.length + 1}`, attempts: 0 } as Row;
            table.push(row);
            return { data: row, error: null };
          },
        }),
      }),
      select: () => ({
        eq: (col: keyof Row, val: unknown) => ({
          maybeSingle: async () => ({ data: table.find((r) => r[col] === val) ?? null }),
          lt: () => ({ order: () => ({ limit: async () => ({ data: table.filter((r) => r[col] === val) }) }) }),
        }),
      }),
      update: (patch: Partial<Row>) => ({ eq: async (_c: string, id: string) => Object.assign(table.find((r) => r.id === id)!, patch) }),
    }),
  }),
}));

describe("MOCK email sending (simulated database + Resend)", () => {
  beforeEach(() => {
    sent.length = 0;
    table.length = 0;
    failNext = 0;
    Object.assign(env, { RESEND_API_KEY: "re_test", EMAIL_FROM: "SourceHub <orders@sourcehub-shop.com>" });
  });
  const tpl = { template: "payment_failed", data: { name: "Rahim", orderNumber: "SH-1", url: "https://x/cart" } } as const;

  it("validates the sender address", async () => {
    const { senderDomain } = await import("@/lib/email/send");
    expect(senderDomain("SourceHub <orders@sourcehub-shop.com>")).toBe("sourcehub-shop.com");
    expect(senderDomain("orders@sourcehub-shop.com")).toBe("sourcehub-shop.com");
    expect(senderDomain("SourceHub Staging <onboarding@resend.dev>")).toBe("resend.dev");
    expect(senderDomain("me@gmail.com")).toBeNull();
    expect(senderDomain("not an email")).toBeNull();
    expect(senderDomain(undefined)).toBeNull();
  });
  it("exactly once: the same dedupe key never sends twice", async () => {
    const { sendEmail } = await import("@/lib/email/send");
    expect(await sendEmail("a@example.com", tpl, { dedupeKey: "payment_failed:p1" })).toMatchObject({ ok: true });
    expect(await sendEmail("a@example.com", tpl, { dedupeKey: "payment_failed:p1" })).toMatchObject({ ok: true, duplicate: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].key).toBe("payment_failed:p1"); // also passed to Resend as the idempotency key
    expect(table).toHaveLength(1);
  });
  it("retries transient errors in place (one log row), then succeeds", async () => {
    const { sendEmail } = await import("@/lib/email/send");
    failNext = 2;
    expect((await sendEmail("a@example.com", tpl, { dedupeKey: "k2" })).ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(table).toHaveLength(1);
    expect(table[0]).toMatchObject({ status: "sent", attempts: 3 });
  });
  it("after 3 failures the row is marked failed; a later call with the same key retries that row", async () => {
    const { sendEmail } = await import("@/lib/email/send");
    failNext = 3;
    expect((await sendEmail("a@example.com", tpl, { dedupeKey: "k3" })).ok).toBe(false);
    expect(table[0]).toMatchObject({ status: "failed", attempts: 3 });
    expect((await sendEmail("a@example.com", tpl, { dedupeKey: "k3" })).ok).toBe(true);
    expect(table).toHaveLength(1);
    expect(table[0].status).toBe("sent");
  });
  it("not configured → logged as skipped, nothing sent", async () => {
    delete env.RESEND_API_KEY;
    const { sendEmail } = await import("@/lib/email/send");
    expect(await sendEmail("a@example.com", tpl)).toMatchObject({ ok: false, skipped: true });
    expect(sent).toHaveLength(0);
    expect(table[0].status).toBe("skipped");
  });
  it("an invalid sender (public mailbox) is refused before sending", async () => {
    env.EMAIL_FROM = "me@gmail.com";
    const { sendEmail } = await import("@/lib/email/send");
    expect((await sendEmail("a@example.com", tpl)).ok).toBe(false);
    expect(sent).toHaveLength(0);
    expect(table[0].status).toBe("failed");
  });
});
