/**
 * Following a consulate's visa interview wait: closed until the switch is on, double opt-in before anything, an email
 * only when State prints a different figure (never for the same one, never a zero for "NA"), one email an address a
 * day, the day's pool charged first, and the stop link ending it.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Tracked, so each test's own scheduled work is settled before the next test starts (test-utils/convexSettle.ts).
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { oneClickUnsubscribeUrl } from "../lib/prefsLink";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

const SECRET = "test-unsubscribe-secret";
const SERVER = "test-server-secret";
const originalFetch = global.fetch;
const WORK = "H,L,O,P,Q|next";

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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", SERVER);
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
  vi.stubEnv("VISA_WAIT_FOLLOW_OPEN", "on");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

/** A cell as the server sends it: [post, visa_class, measure, wait_text, kind, amount, unit, bound, days]. */
const cell = (post: string, months: number | null, visa = "H,L,O,P,Q") =>
  months === null
    ? [post, visa, "next", "NA", "na", null, null, null, null]
    : [post, visa, "next", `${months} Months`, "value", months, "month", null, months * 30];

const table = (reading: string, hyd: number | null, mum: number | null = 2) => ({
  reading,
  rows: [cell("Hyderabad", hyd), cell("Mumbai (Bombay)", mum), cell("Hyderabad", 1, "F,M,J")],
});

async function post(t: T, body: unknown, secret: string | null = SERVER) {
  const res = await t.fetch("/visa-wait-update", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify(body),
  });
  await finishScheduledNow(t);
  return res;
}

async function signUp(t: T, email: string, slug = "hyderabad", column = WORK) {
  const res = await t.fetch("/posted-alert/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, column, post: slug }),
  });
  await finishScheduledNow(t);
  return res;
}

async function confirm(t: T, email: string) {
  const token = await makeUnsubscribeToken(email, SECRET, "posted-confirm");
  return await t.fetch(`/posted-alert/confirm?token=${encodeURIComponent(token)}`, { method: "POST" });
}

const rows = (t: T) => t.run(async (ctx) => ctx.db.query("postedAlerts").collect());
const later = (iso: string) => vi.setSystemTime(new Date(iso));

/** A confirmed follow of Hyderabad's work visa wait, over a table held from before it. */
async function followed(t: T, email = "a@example.com") {
  await post(t, table("2026-10-21", 1.5));
  expect((await signUp(t, email)).status).toBe(200);
  await confirm(t, email);
}

describe("the switch", () => {
  it("refuses the sign-up while it's off, and writes nothing", async () => {
    vi.stubEnv("VISA_WAIT_FOLLOW_OPEN", "");
    const t = createTestContext();
    const { sends } = stub();
    await post(t, table("2026-10-21", 1.5));
    expect((await signUp(t, "a@example.com")).status).toBe(400);
    expect(await rows(t)).toHaveLength(0);
    expect(sends).toHaveLength(0);
  });

  it("refuses a consulate State's table doesn't list, and a column it doesn't print", async () => {
    const t = createTestContext();
    stub();
    await post(t, table("2026-10-21", 1.5));
    expect((await signUp(t, "a@example.com", "atlantis")).status).toBe(400);
    expect((await signUp(t, "a@example.com", "hyderabad", "H-1B|next")).status).toBe(400);
    expect(await rows(t)).toHaveLength(0);
  });
});

describe("who is told what", () => {
  it("sends nothing before the confirm click, nor for a figure that changed before it", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, table("2026-10-21", 1.5));
    await signUp(t, "a@example.com");
    later("2026-12-02T12:00:00Z");
    await post(t, table("2026-11-20", 3));
    expect(alerts(sends)).toHaveLength(0);
    later("2026-12-03T12:00:00Z");
    await confirm(t, "a@example.com");
    await post(t, table("2026-11-20", 3));
    expect(alerts(sends)).toHaveLength(0);
  });

  it("tells a change once, with the old figure, the new one, which way and State's date", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await post(t, table("2026-11-20", 2.5));
    const told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]!.subject).toBe("New work visa interview wait in Hyderabad: 2.5 months");
    expect(told[0]!.text).toContain("- 2.5 months, longer than 1.5 months before. The State Department's table of November 20, 2026; the figure before is from its table of October 21, 2026.");
    expect(told[0]!.text).toContain("https://permtracker.app/visa-wait-times?q=Hyderabad#every");
    expect(told[0]!.text).not.toContain("Mumbai");
    // The same table again, and a newer one with the same figure, say nothing.
    later("2026-12-09T12:00:00Z");
    await post(t, table("2026-11-20", 2.5));
    await post(t, table("2026-12-18", 2.5));
    expect(alerts(sends)).toHaveLength(1);
  });

  it("says NA in words both ways, and nothing when it stays NA", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await post(t, table("2026-11-20", null));
    later("2026-12-07T12:00:00Z");
    await post(t, table("2026-12-18", null));
    later("2026-12-09T12:00:00Z");
    await post(t, table("2027-01-20", 0.5));
    const told = alerts(sends);
    expect(told).toHaveLength(2);
    expect(told[0]!.text).toContain("- No figure now, where the State Department printed 1.5 months before.");
    expect(told[1]!.text).toContain("- 0.5 months, where the State Department printed no figure before.");
    expect(told[0]!.text).not.toContain("0 months");
  });

  it("ignores an older table, and keeps a second change the same day for the next day", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await post(t, table("2026-11-20", 2.5));
    await post(t, table("2026-09-01", 9));
    later("2026-12-05T15:00:00Z");
    await post(t, table("2026-12-04", 3));
    expect(alerts(sends)).toHaveLength(1);
    later("2026-12-06T15:00:00Z");
    await post(t, table("2026-12-04", 3));
    const told = alerts(sends);
    expect(told).toHaveLength(2);
    expect(told[1]!.text).toContain("- 3 months, longer than 2.5 months before.");
    expect(told[1]!.text).toContain("from its table of November 20, 2026.");
  });

  it("says nothing for a figure that changes and changes back before the send", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await t.run(async (ctx) => {
      for (let i = 0; i < windowFor("postedAlert").limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.postedAlert.key);
    });
    await post(t, table("2026-11-20", 2.5));
    later("2026-12-05T15:00:00Z");
    await post(t, table("2026-12-04", 1.5));
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    later("2026-12-06T12:00:00Z");
    await post(t, table("2026-12-04", 1.5));
    expect(alerts(sends)).toHaveLength(0);
    // A later change is told against the figure the person last saw, with its own table's day.
    later("2026-12-09T12:00:00Z");
    await post(t, table("2026-12-18", 3));
    expect(alerts(sends)).toHaveLength(1);
    expect(alerts(sends)[0]!.text).toContain("longer than 1.5 months before.");
    expect(alerts(sends)[0]!.text).toContain("from its table of October 21, 2026.");
  });

  it("sets a change told late against what the person last saw", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await t.run(async (ctx) => {
      for (let i = 0; i < windowFor("postedAlert").limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.postedAlert.key);
    });
    await post(t, table("2026-11-20", 2.5));
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    later("2026-12-06T12:00:00Z");
    await post(t, table("2026-12-04", 3));
    expect(alerts(sends)[0]!.text).toContain("- 3 months, longer than 1.5 months before.");
  });

  it("names every follow of an address that changed in one email", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-02T12:00:00Z");
    await signUp(t, "a@example.com", "mumbai");
    later("2026-12-02T12:30:00Z");
    await post(t, table("2026-10-21", 1.5));
    await confirm(t, "a@example.com");
    later("2026-12-05T12:00:00Z");
    await post(t, table("2026-11-20", 1, 3));
    const told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]!.subject).toBe("New visa interview waits you follow");
    expect(told[0]!.text).toContain("The work visa interview wait in Hyderabad:");
    expect(told[0]!.text).toContain("- 1 month, shorter than 1.5 months before.");
    expect(told[0]!.text).toContain("The work visa interview wait in Mumbai:");
  });

  it("charges the pool before a send: a spent pool sends nothing and the follow stays owed", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    later("2026-12-05T12:00:00Z");
    await t.run(async (ctx) => {
      for (let i = 0; i < windowFor("postedAlert").limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.postedAlert.key);
    });
    await post(t, table("2026-11-20", 2.5));
    expect(alerts(sends)).toHaveLength(0);
    const [row] = await rows(t);
    expect(row!.lastSentDay).toBeUndefined();
    expect(row!.sendingAt).toBeUndefined();
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    await post(t, table("2026-11-20", 2.5));
    expect(alerts(sends)).toHaveLength(1);
  });

  it("ends by the one-click stop link", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await followed(t);
    const [row] = await rows(t);
    const prefs = await makeUnsubscribeToken("a@example.com", SECRET, "prefs");
    const url = new URL(oneClickUnsubscribeUrl(prefs, "posted", row!._id));
    await t.fetch(`${url.pathname}${url.search}`, { method: "POST" });
    later("2026-12-05T12:00:00Z");
    await post(t, table("2026-11-20", 2.5));
    expect(alerts(sends)).toHaveLength(0);
  });

  it("refuses the server route without the secret", async () => {
    const t = createTestContext();
    stub();
    expect((await post(t, table("2026-10-21", 1.5), "wrong")).status).toBe(401);
  });
});
