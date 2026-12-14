/**
 * Following a USCIS form's filing month: closed while the switch is off, double opt-in before any alert, one email per
 * follow and never a second, the day's pool charged before the send, and the stop links ending it.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Tracked, so each test's own scheduled work is settled before the next test starts (test-utils/convexSettle.ts).
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { BUDGETS } from "../lib/alertBudgets";
import { oneClickUnsubscribeUrl } from "../lib/prefsLink";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { FILING_MONTH_ALERTS_CLOSED } from "../lib/monthAlerts";

const SECRET = "test-unsubscribe-secret";
const SERVER = "test-server-secret";
const originalFetch = global.fetch;

type T = ReturnType<typeof createTestContext>;

function stub(): { sends: { to: string; subject: string; text: string }[] } {
  const sends: { to: string; subject: string; text: string }[] = [];
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    sends.push({ to: String(body.to ?? ""), subject: String(body.subject ?? ""), text: String(body.text ?? "") });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { sends };
}

const alerts = <S extends { subject: string }>(sends: S[]): S[] => sends.filter((s) => !s.subject.startsWith("Confirm:"));

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", SERVER);
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "on");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

/** One I-765 month's figure, `decided` of its 100 cases decided. */
const fig = (decided: number) => ({
  counted: 100,
  drawn_cases: 100,
  groups: {
    approved: { share: decided, low: decided, high: decided, count: Math.round(decided * 100) },
    waiting: { share: 1 - decided, low: 1 - decided, high: 1 - decided, count: 100 - Math.round(decided * 100) },
  },
});

/** The server's months after a load: each month's decided share for the I-765. */
async function update(t: T, decided: Record<string, number>, secret: string | null = SERVER) {
  const by_month = Object.fromEntries(Object.entries(decided).map(([m, d]) => [m, { _walked_share: 0, "I-765": fig(d) }]));
  return await t.fetch("/month-update", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify({ asOf: "2026-12-13", by_month }),
  });
}

/** September reached; October a third decided; December still filling. */
const BEFORE = { "2026-08": 0.9, "2026-09": 0.6, "2026-10": 0.3, "2026-11": 0.1, "2026-12": 0 };
/** October reached. */
const AFTER = { ...BEFORE, "2026-10": 0.55 };

async function signUp(t: T, email: string, month = "2026-10") {
  return await t.fetch("/month-alert/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, form: "I-765", month }),
  });
}

async function confirm(t: T, email: string) {
  const token = await makeUnsubscribeToken(email, SECRET, "month-confirm");
  return await t.fetch(`/month-alert/confirm?token=${encodeURIComponent(token)}`, { method: "POST" });
}

async function rows(t: T) {
  return await t.run(async (ctx) => ctx.db.query("monthAlerts").collect());
}

describe("while the switch is off", () => {
  it("refuses the sign-up and the confirm link in a plain sentence, and sends nothing", async () => {
    vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "");
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    const res = await signUp(t, "a@example.com");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { message: string }).message).toBe(FILING_MONTH_ALERTS_CLOSED);
    expect(await rows(t)).toHaveLength(0);
    expect(await t.query(internal.monthAlerts.pendingForToken, { token: "x" })).toEqual([]);

    // A follow confirmed before the switch went off hears nothing while it's off.
    const id = await t.run(async (ctx) =>
      ctx.db.insert("monthAlerts", { email: "b@example.com", form: "I-765", month: "2026-10", createdAt: Date.now(), confirmedAt: Date.now() }),
    );
    expect(FILING_MONTH_ALERTS_CLOSED).toMatch(/^Emails about a filing month/);
    expect(await (await confirm(t, "b@example.com")).text()).toContain("Emails about a filing month");
    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(0);
    expect((await t.run(async (ctx) => ctx.db.get(id)))!.answeredAt).toBeUndefined();
  });
});

describe("signing up", () => {
  it("writes an unconfirmed follow and one confirmation, and an unconfirmed follow is never told", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    expect((await signUp(t, "C@Example.com")).status).toBe(200);
    await finishScheduledNow(t);
    const [row] = await rows(t);
    expect(row).toMatchObject({ email: "c@example.com", form: "I-765", pendingMonth: "2026-10" });
    expect(row!.confirmedAt).toBeUndefined();
    expect(sends.filter((s) => s.subject.startsWith("Confirm:"))).toHaveLength(1);

    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(alerts(sends)).toHaveLength(0);
  });

  it("refuses a month USCIS has reached, and one the sample doesn't hold", async () => {
    const t = createTestContext();
    stub();
    await update(t, BEFORE);
    const reached = await signUp(t, "d@example.com", "2026-09");
    expect(reached.status).toBe(400);
    expect(((await reached.json()) as { message: string }).message).toMatch(/already reached I-765s filed online in September 2026/);
    expect((await signUp(t, "d@example.com", "2027-01")).status).toBe(400);
    expect(await rows(t)).toHaveLength(0);
  });

  it("answers at the confirming click a month reached since the sign-up, with no email", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    await signUp(t, "e@example.com");
    await finishScheduledNow(t);
    await update(t, AFTER);
    const page = await (await confirm(t, "e@example.com")).text();
    expect(page).toContain("already reached I-765s filed online in October 2026");
    expect((await rows(t))[0]!.answeredAt).toBeDefined();
    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(alerts(sends)).toHaveLength(0);
  });
});

describe("the one email", () => {
  it("goes once a confirmed follow's month is reached, and never again", async () => {
    vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    await signUp(t, "f@example.com");
    await finishScheduledNow(t);
    expect(await (await confirm(t, "f@example.com")).text()).toContain("when USCIS reaches I-765s filed online in October 2026");

    await update(t, BEFORE);
    await finishScheduledNow(t);
    expect(alerts(sends)).toHaveLength(0);

    await update(t, AFTER);
    await finishScheduledNow(t);
    await update(t, { ...AFTER, "2026-11": 0.7 });
    await finishScheduledNow(t);
    const told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ to: "f@example.com", subject: "USCIS has reached I-765s filed online in October 2026" });
    expect(told[0]!.text).toContain("/uscis-processing-times/i-765/2026-10");
    expect(told[0]!.text).toContain("/prefs?token=");
    expect((await rows(t))[0]).toMatchObject({ answeredMonth: "2026-10" });
  });

  it("is refused by a spent pool before anything goes, and goes at the next load once the pool has room", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    const id = await t.run(async (ctx) =>
      ctx.db.insert("monthAlerts", { email: "g@example.com", form: "I-765", month: "2026-10", createdAt: Date.now(), confirmedAt: Date.now() }),
    );
    await t.run(async (ctx) => {
      for (let i = 0; i < BUDGETS.monthAlert.limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.monthAlert.key);
    });
    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(0);
    const owed = (await t.run(async (ctx) => ctx.db.get(id)))!;
    expect(owed.answeredAt).toBeUndefined();
    expect(owed.sendingAt).toBeUndefined();
    const outbox = await t.run(async (ctx) => ctx.db.query("alertOutbox").collect());
    expect(outbox).toHaveLength(0);

    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(alerts(sends)).toHaveLength(1);
  });
});

describe("stopping it", () => {
  it("ends by the one-click link, and the preferences page lists and turns it off", async () => {
    vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
    const t = createTestContext();
    const { sends } = stub();
    await update(t, BEFORE);
    const insert = (email: string) =>
      t.run(async (ctx) => ctx.db.insert("monthAlerts", { email, form: "I-765", month: "2026-10", createdAt: Date.now(), confirmedAt: Date.now() }));
    const clicked = await insert("h@example.com");
    const listed = await insert("i@example.com");

    const prefs = await makeUnsubscribeToken("h@example.com", SECRET, "prefs");
    const url = new URL(oneClickUnsubscribeUrl(prefs, "month", clicked));
    expect((await t.fetch(`${url.pathname}${url.search}`)).status).toBe(200);
    expect((await t.run(async (ctx) => ctx.db.get(clicked)))!.unsubscribedAt).toBeUndefined();
    await t.fetch(`${url.pathname}${url.search}`, { method: "POST" });

    const token = await makeUnsubscribeToken("i@example.com", SECRET, "prefs");
    const state = await t.mutation(internal.emailPrefs.stateByToken, { token });
    expect(state?.monthAlerts).toEqual([{ id: listed, form: "I-765", month: "2026-10", confirmed: true, answered: false, active: true }]);
    const after = await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "month", id: listed });
    expect(after?.monthAlerts[0]?.active).toBe(false);

    await update(t, AFTER);
    await finishScheduledNow(t);
    expect(alerts(sends)).toHaveLength(0);
  });
});

describe("the server's update", () => {
  it("is refused without the server's secret", async () => {
    const t = createTestContext();
    stub();
    expect((await update(t, BEFORE, null)).status).toBe(401);
    expect((await update(t, BEFORE, "wrong")).status).toBe(401);
  });
});

describe("a confirmed follow and a new month someone asks for", () => {
  it("stays live while the new month waits for its own confirmation", async () => {
    const { isLive } = await import("../monthAlerts");
    const base = { email: "a@example.com", form: "I-765", month: "2026-10", createdAt: 1, confirmedAt: 2 } as never as Parameters<typeof isLive>[0];
    expect(isLive(base)).toBe(true);
    expect(isLive({ ...base, pendingMonth: "2026-11" })).toBe(true);
    expect(isLive({ ...base, unsubscribedAt: 3 })).toBe(false);
    expect(isLive({ ...base, answeredAt: 3 })).toBe(false);
  });
});
