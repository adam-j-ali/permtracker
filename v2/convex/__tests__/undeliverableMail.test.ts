/**
 * An address that can't take mail stops being mailed: Resend's word that it hard-bounced, was marked as spam or is on
 * its suppression list (POST /resend-inbound, signed), turns off every list mail to it, and nobody else's.
 *
 * @module
 */
import { Webhook } from "svix";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { addWatcher } from "../lib/uscisWatchStore";

type T = ReturnType<typeof createTestContext>;

const WEBHOOK_SECRET = Buffer.from("undeliverable-test-secret-0123").toString("base64");
const GONE = "gone@example.com";
const KEPT = "kept@example.com";
const originalFetch = global.fetch;

beforeEach(() => {
  vi.stubEnv("RESEND_WEBHOOK_SECRET", WEBHOOK_SECRET);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret");
  vi.stubEnv("BLOCKED_EMAILS", "");
  global.fetch = (async () =>
    new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

async function post(t: T, event: unknown, signed = true) {
  const raw = JSON.stringify(event);
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const at = new Date();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (signed) {
    headers["svix-id"] = id;
    headers["svix-timestamp"] = String(Math.floor(at.getTime() / 1000));
    headers["svix-signature"] = new Webhook(WEBHOOK_SECRET).sign(id, at, raw);
  }
  return await t.fetch("/resend-inbound", { method: "POST", headers, body: raw });
}

/** One address with a live case alert, a receipt watch and product news. */
async function seed(t: T, email: string) {
  await t.run(async (ctx) => {
    await ctx.db.insert("caseStatusAlerts", { email, caseNumber: "G-100-26125-868956", confirmedAt: Date.now(), createdAt: Date.now() });
    await addWatcher(ctx, email === GONE ? "IOE0000000001" : "IOE0000000002");
    await ctx.db.insert("uscisWatches", {
      email,
      receipt: email === GONE ? "IOE0000000001" : "IOE0000000002",
      createdAt: Date.now(),
      confirmedAt: Date.now(),
    });
    await ctx.db.insert("newsSubscribers", { email, confirmedAt: Date.now(), createdAt: Date.now() });
  });
}

async function state(t: T, email: string) {
  return await t.run(async (ctx) => {
    const alert = await ctx.db.query("caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", email)).first();
    const watches = await ctx.db.query("uscisWatches").withIndex("by_email", (q) => q.eq("email", email)).collect();
    const news = await ctx.db.query("newsSubscribers").withIndex("by_email", (q) => q.eq("email", email)).first();
    return { alertOff: alert?.unsubscribedAt !== undefined, watches: watches.length, newsOff: news?.unsubscribedAt !== undefined };
  });
}

const bounced = (type: string, to: string[] = [GONE]) => ({
  type: "email.bounced",
  created_at: "2026-12-07T05:00:00.000Z",
  data: {
    email_id: "e1",
    to,
    subject: "Your PERM case is now CERTIFIED",
    bounce: { type, subType: "General", message: "mailbox unavailable" },
  },
});

describe("POST /resend-inbound: an address that can't take mail", () => {
  it("turns off every list mail to an address that hard-bounced, and leaves everyone else's", async () => {
    const t = createTestContext();
    await seed(t, GONE);
    await seed(t, KEPT);
    const res = await post(t, bounced("Permanent"));
    expect(res.status).toBe(200);
    expect(await state(t, GONE)).toEqual({ alertOff: true, watches: 0, newsOff: true });
    expect(await state(t, KEPT)).toEqual({ alertOff: false, watches: 1, newsOff: false });
  }, 60_000);

  it("leaves a soft bounce alone: the next email may arrive", async () => {
    const t = createTestContext();
    await seed(t, GONE);
    await post(t, bounced("Transient"));
    expect(await state(t, GONE)).toEqual({ alertOff: false, watches: 1, newsOff: false });
  }, 60_000);

  it("turns mail off for a spam complaint, a suppressed send and an address put on the suppression list", async () => {
    for (const event of [
      { type: "email.complained", created_at: "2026-12-07T05:00:00.000Z", data: { email_id: "e2", to: [GONE] } },
      { type: "email.suppressed", created_at: "2026-12-07T05:00:00.000Z", data: { email_id: "e3", to: [GONE] } },
      { type: "suppression.added", created_at: "2026-12-07T05:00:00.000Z", data: { id: "s1", email: GONE, origin: "bounce" } },
    ]) {
      const t = createTestContext();
      await seed(t, GONE);
      expect((await post(t, event)).status).toBe(200);
      expect(await state(t, GONE)).toEqual({ alertOff: true, watches: 0, newsOff: true });
    }
  }, 60_000);

  it("does nothing for an unsigned event", async () => {
    const t = createTestContext();
    await seed(t, GONE);
    expect((await post(t, bounced("Permanent"), false)).status).toBe(401);
    expect(await state(t, GONE)).toEqual({ alertOff: false, watches: 1, newsOff: false });
  }, 60_000);
});
