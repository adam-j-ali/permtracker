/**
 * Following USCIS's posted processing time: double opt-in before any alert, one email per address a day naming every
 * follow whose figure changed, nothing when the figure didn't, the day's pool charged before the send, and the stop
 * links ending it.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Tracked, so each test's own scheduled work is settled before the next test starts (test-utils/convexSettle.ts).
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { oneClickUnsubscribeUrl } from "../lib/prefsLink";
import { recordRateLimitAttempt } from "../lib/rateLimit";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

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
  // The paid plan: a posted time alert goes at once instead of waiting for the day's bundle.
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

const EB = "Employment-based adjustment applications";
const FAM = "Family-based adjustment applications";
const row = (form: string, subtype: string, office: string, posted: number | null, label: string) => ({
  form,
  subtype,
  office,
  posted,
  postedText: posted === null ? "See notes" : `${posted} Months`,
  label,
  officeLabel: null,
});

/** One USCIS posting: the I-485's employment-based time for every field office, and Houston's and Dallas's own. */
function posting(published: string, eb: number, hou: number) {
  return {
    published,
    rows: [
      row("I-485", "131A", "FOD", eb, EB),
      row("I-485", "131A-FAM", "HOU", hou, FAM),
      row("I-485", "131A-FAM", "DAL", 10, FAM),
      row("I-765", "C9", "NBC", 12, "Based on a pending adjustment application"),
      row("I-765", "C26", "NBC", null, "H-4 spouse"),
    ],
  };
}

async function post(t: T, body: unknown, secret: string | null = SERVER) {
  const res = await t.fetch("/posted-update", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify(body),
  });
  await finishScheduledNow(t);
  return res;
}

async function signUp(t: T, email: string, form = "I-485", office?: string) {
  return await t.fetch("/posted-alert/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, form, ...(office ? { office } : {}) }),
  });
}

async function confirm(t: T, email: string) {
  const token = await makeUnsubscribeToken(email, SECRET, "posted-confirm");
  return await t.fetch(`/posted-alert/confirm?token=${encodeURIComponent(token)}`, { method: "POST" });
}

/** A follow confirmed by hand, told through `told`. */
async function follow(t: T, email: string, told: string, office?: string): Promise<Id<"postedAlerts">> {
  return await t.run(async (ctx) =>
    ctx.db.insert("postedAlerts", { email, form: "I-485", office, createdAt: Date.now(), confirmedAt: Date.now(), toldThrough: told }),
  );
}

const rowOf = (t: T, id: Id<"postedAlerts">) => t.run(async (ctx) => ctx.db.get(id));

describe("signing up", () => {
  it("writes an unconfirmed follow and one confirmation, and nothing is sent until the click", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, posting("2026-11-14", 8, 12.5));
    expect((await signUp(t, "A@Example.com")).status).toBe(200);
    await finishScheduledNow(t);
    const [staged] = await t.run(async (ctx) => ctx.db.query("postedAlerts").collect());
    expect(staged).toMatchObject({ email: "a@example.com", form: "I-485", pending: true });
    expect(staged!.confirmedAt).toBeUndefined();
    expect(sends.map((s) => s.subject)).toEqual(["Confirm: an email when USCIS posts a new time for the I-485"]);

    // USCIS posts a different figure before the click: nobody is told.
    await post(t, posting("2026-12-15", 9.5, 12.5));
    expect(alerts(sends)).toHaveLength(0);

    const page = await (await confirm(t, "a@example.com")).text();
    expect(page).toContain("when USCIS posts a new processing time for the I-485");
    // A figure that changed before the click is the page's news, never an email.
    expect((await rowOf(t, staged!._id))).toMatchObject({ toldThrough: "2026-12-15", confirmedAt: expect.any(Number) });
    await post(t, posting("2026-12-15", 9.5, 12.5));
    expect(alerts(sends)).toHaveLength(0);

    await post(t, posting("2027-01-14", 10, 12.5));
    const told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ to: "a@example.com", subject: "USCIS posted a new time for the I-485" });
    expect(told[0]!.text).toContain("USCIS posted new processing times on January 14, 2027. Each figure before is from its December 15, 2026 posting.");
    expect(told[0]!.text).toContain(`- ${EB}: 10 months, up from 9.5 months.`);
    expect(told[0]!.text).toContain("https://permtracker.app/uscis-processing-times/i-485#posted");
    expect(told[0]!.text).toMatch(/\/prefs\/unsubscribe\?token=[^\s]+&kind=posted&id=/);
    expect(told[0]!.text).toContain("/prefs?token=");
  });

  it("refuses a center, an office for another form, and a form with no page", async () => {
    const t = createTestContext();
    stub();
    expect((await signUp(t, "b@example.com", "I-485", "NBC")).status).toBe(400);
    expect((await signUp(t, "b@example.com", "I-765", "HOU")).status).toBe(400);
    expect((await signUp(t, "b@example.com", "I-999")).status).toBe(400);
    expect(await t.run(async (ctx) => ctx.db.query("postedAlerts").collect())).toHaveLength(0);
    expect((await signUp(t, "b@example.com", "I-485", "hou")).status).toBe(200);
  });
});

describe("the email", () => {
  it("goes once a day to an address, naming every follow whose figure changed", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, posting("2026-11-14", 8, 12.5));
    const form = await follow(t, "c@example.com", "2026-11-14");
    const office = await follow(t, "c@example.com", "2026-11-14", "HOU");

    await post(t, posting("2026-12-15", 9.5, 14));
    let told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]!.subject).toBe("USCIS posted new processing times you follow");
    expect(told[0]!.text).toContain("USCIS's posted time for the I-485:");
    expect(told[0]!.text).toContain(`- ${EB}: 9.5 months, up from 8 months.`);
    expect(told[0]!.text).toContain("USCIS's posted time for family-based I-485s at the Houston field office:");
    expect(told[0]!.text).toContain("- 14 months, up from 12.5 months.");
    expect(told[0]!.text).toContain("https://permtracker.app/i485-by-field-office/houston-texas#posted-time");
    // Dallas didn't move, and the I-765 isn't followed: neither is named.
    expect(told[0]!.text).not.toContain("Dallas");
    expect(told[0]!.text).not.toContain("I-765");
    expect((await rowOf(t, form))!.toldThrough).toBe("2026-12-15");
    expect((await rowOf(t, office))!.toldThrough).toBe("2026-12-15");

    // A second posting the same day waits: the address had its one email.
    await post(t, posting("2026-12-16", 10, 14));
    expect(alerts(sends)).toHaveLength(1);

    // The next day the server's run sends it, the same posting again.
    await t.run(async (ctx) => {
      for (const id of [form, office]) await ctx.db.patch(id, { lastSentDay: "2000-01-01" });
    });
    await post(t, posting("2026-12-16", 10, 14));
    told = alerts(sends);
    expect(told).toHaveLength(2);
    expect(told[1]!.subject).toBe("USCIS posted a new time for the I-485");
    expect(told[1]!.text).toContain(`- ${EB}: 10 months, up from 9.5 months.`);
    expect(told[1]!.text).not.toContain("Houston");
  });

  it("tells an office's N-400 follower of that office's N-400 time, never its I-485 one", async () => {
    const t = createTestContext();
    const { sends } = stub();
    const at = (published: string, hou: number, n400: number) => {
      const p = posting(published, 8, hou);
      return { ...p, rows: [...p.rows, row("N-400", "160A", "HOU", n400, "Application for Naturalization")] };
    };
    await post(t, at("2026-11-14", 12.5, 7));
    expect((await signUp(t, "n@example.com", "N-400", "HOU")).status).toBe(200);
    await confirm(t, "n@example.com");
    await post(t, at("2026-12-15", 14, 7));
    expect(alerts(sends)).toHaveLength(0);
    await post(t, at("2027-01-14", 14, 6.5));
    const told = alerts(sends);
    expect(told).toHaveLength(1);
    expect(told[0]!.subject).toBe("USCIS posted a new N-400 time for Houston");
    expect(told[0]!.text).toContain("USCIS's posted time for N-400s at the Houston field office:");
    expect(told[0]!.text).toContain("- 6.5 months, down from 7 months.");
    expect(told[0]!.text).toContain("/n400-by-field-office/houston-texas#posted-time");
  });

  it("says nothing when USCIS posts the same figure again, or a note in place of one", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, posting("2026-11-14", 8, 12.5));
    await follow(t, "d@example.com", "2026-11-14");
    await follow(t, "d@example.com", "2026-11-14", "HOU");
    await post(t, posting("2026-12-15", 8, 12.5));
    await post(t, posting("2026-12-15", 8, 12.5));
    const noted = posting("2027-01-14", 8, 12.5);
    noted.rows[0] = row("I-485", "131A", "FOD", null, EB);
    await post(t, noted);
    expect(alerts(sends)).toHaveLength(0);
    const eb = await t.run(async (ctx) =>
      ctx.db.query("postedReadings").withIndex("by_form_office", (q) => q.eq("form", "I-485").eq("office", undefined).eq("subtype", "131A")).first(),
    );
    // The figure is kept from the posting that printed one, with no change recorded.
    expect(eb).toMatchObject({ low: 8, high: 8, published: "2026-12-15" });
    expect(eb!.changedOn).toBeUndefined();
  });

  it("is refused by a spent pool before anything goes, and goes at the next run once the pool has room", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, posting("2026-11-14", 8, 12.5));
    const id = await follow(t, "e@example.com", "2026-11-14");
    // The pool as this plan sizes it (a paid plan scales every pool).
    await t.run(async (ctx) => {
      for (let i = 0; i < windowFor("postedAlert").limit; i++) await recordRateLimitAttempt(ctx, "all", BUDGETS.postedAlert.key);
    });
    await post(t, posting("2026-12-15", 9.5, 12.5));
    expect(sends).toHaveLength(0);
    const owed = (await rowOf(t, id))!;
    expect(owed.toldThrough).toBe("2026-11-14");
    expect(owed.sendingAt).toBeUndefined();
    expect(owed.lastSentDay).toBeUndefined();
    expect(await t.run(async (ctx) => ctx.db.query("alertOutbox").collect())).toHaveLength(0);

    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("rateLimits").collect()) await ctx.db.delete(r._id);
    });
    await post(t, posting("2026-12-15", 9.5, 12.5));
    expect(alerts(sends)).toHaveLength(1);
    expect((await rowOf(t, id))!.toldThrough).toBe("2026-12-15");
  });
});

describe("stopping it", () => {
  it("ends by the one-click link, and the preferences page lists and turns it off", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await post(t, posting("2026-11-14", 8, 12.5));
    const clicked = await follow(t, "f@example.com", "2026-11-14");
    const listed = await follow(t, "g@example.com", "2026-11-14", "HOU");

    const prefs = await makeUnsubscribeToken("f@example.com", SECRET, "prefs");
    const url = new URL(oneClickUnsubscribeUrl(prefs, "posted", clicked));
    expect((await t.fetch(`${url.pathname}${url.search}`)).status).toBe(200);
    expect((await rowOf(t, clicked))!.unsubscribedAt).toBeUndefined();
    await t.fetch(`${url.pathname}${url.search}`, { method: "POST" });
    expect((await rowOf(t, clicked))!.unsubscribedAt).toBeDefined();

    const token = await makeUnsubscribeToken("g@example.com", SECRET, "prefs");
    const state = await t.mutation(internal.emailPrefs.stateByToken, { token });
    expect(state?.postedAlerts).toEqual([
      {
        id: listed,
        form: "I-485",
        office: "HOU",
        what: "family-based I-485s at the Houston field office",
        label: "Posted time for family-based I-485s at the Houston field office",
        confirmed: true,
        active: true,
      },
    ]);
    const after = await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "posted", id: listed });
    expect(after?.postedAlerts[0]?.active).toBe(false);

    await post(t, posting("2026-12-15", 9.5, 14));
    expect(alerts(sends)).toHaveLength(0);
  });
});

describe("the server's update", () => {
  it("is refused without the server's secret, and a body that isn't a posting is refused whole", async () => {
    const t = createTestContext();
    stub();
    expect((await post(t, posting("2026-11-14", 8, 12.5), null)).status).toBe(401);
    expect((await post(t, posting("2026-11-14", 8, 12.5), "wrong")).status).toBe(401);
    expect((await post(t, { published: "soon", rows: [] })).status).toBe(400);
    expect(await t.run(async (ctx) => ctx.db.query("postedReadings").collect())).toHaveLength(0);
  });
});
