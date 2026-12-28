/**
 * Following a USCIS receipt block: double opt-in, news told once, nothing the page already showed told as news,
 * the server's update behind its secret, the stop links, and the next steps never pointing back to PERM.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Tracked, so each test's own scheduled work is settled before the next test starts (test-utils/convexSettle.ts).
import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { internal } from "../_generated/api";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { blockNews, dueKeys, earnedKeys, nextSteps } from "../blockAlerts";
import { parseBlockUpdate } from "../lib/blockUpdate";
import { easternDay as easternDayOf } from "../lib/time";

const SECRET = "test-unsubscribe-secret";
const SERVER = "test-server-secret";
const originalFetch = global.fetch;

type T = ReturnType<typeof createTestContext>;

const counts = (total: number, approved: number, denied = 0, rfe = 0) => ({ total, approved, denied, rfe, waiting: total - approved - denied - rfe });

function stub(): { sends: { to: string; subject: string; text: string }[] } {
  const sends: { to: string; subject: string; text: string }[] = [];
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    sends.push({ to: String(body.to ?? ""), subject: String(body.subject ?? ""), text: String(body.text ?? "") });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { sends };
}

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.stubEnv("WATCHED_CASES_SECRET", SERVER);
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  // The paid plan: a block's news goes at once, as an employer's does.
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

async function follow(t: T, email: string, block = "IOE09366", extra: Record<string, unknown> = {}) {
  return await t.run(async (ctx) =>
    ctx.db.insert("blockAlerts", { email, block, form: "I-765", createdAt: Date.now(), confirmedAt: Date.now(), ...extra }),
  );
}

async function update(t: T, blocks: unknown[], secret: string | null = SERVER) {
  return await t.fetch("/block-update", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify({ asOf: "2026-11-26", blocks }),
  });
}

describe("what counts as news", () => {
  const snap = { every: true, byForm: { "I-765": counts(1000, 520), "I-485": counts(800, 100) } };

  it("names each milestone the followed form has passed, and the block's last number", () => {
    expect(dueKeys(snap, "I-765", [], null)).toEqual(["every", "m25:I-765", "m50:I-765"]);
    expect(dueKeys(snap, "I-485", [], null)).toEqual(["every"]);
  });

  it("tells each piece once", () => {
    expect(dueKeys(snap, "I-765", ["every", "m25:I-765", "m50:I-765"], null)).toEqual([]);
  });

  it("marks what the page already showed as told at the confirming click", () => {
    const told = earnedKeys(snap, "I-765");
    expect(dueKeys(snap, "I-765", told, null)).toEqual([]);
    expect(earnedKeys(null, "I-765")).toEqual([]);
  });

  it("sums a week only against the Monday's own baseline", () => {
    const week = { ...snap, summaryOf: "2026-11-30", summaryFrom: "2026-11-23", summaryByForm: { "I-765": counts(1000, 400) } };
    expect(dueKeys(week, "I-765", ["every", "m25:I-765", "m50:I-765"], "2026-11-30")).toEqual(["week:2026-11-30"]);
    expect(dueKeys(week, "I-765", ["every", "m25:I-765", "m50:I-765"], "2026-12-07")).toEqual([]);
    const news = blockNews("IOE09366", "I-765", ["week:2026-11-30"], week);
    expect(news.subject).toBe("IOE09366 this week: 120 more approved");
    const missed = blockNews("IOE09366", "I-765", ["week:2026-11-30"], { ...week, summaryFrom: "2026-11-16" });
    expect(missed.subject).toBe("IOE09366 since November 16, 2026: 120 more approved");
  });

  it("sends no week summary when nothing in the block moved", () => {
    // Nov 30 2026: three Monday emails said "0 more approved" for blocks whose every count matched Nov 26's, so no case
    // in them had been checked again: that's no news, and the follow promised email when the block's cases move.
    const same = { ...snap, summaryOf: "2026-11-30", summaryFrom: "2026-11-26", summaryByForm: { "I-765": counts(1000, 520), "I-485": counts(800, 100) } };
    expect(dueKeys(same, "I-765", ["every", "m25:I-765", "m50:I-765"], "2026-11-30")).toEqual([]);
    expect(dueKeys(same, undefined, ["every", "m25:all"], "2026-11-30")).toEqual([]);
  });

  it("never counts cases checked for the first time as newly approved", () => {
    // Nov 30 2026: IOE09362's I-485s were 190 checked on Nov 26 and 13,344 by Monday, and the email said "5,176 more
    // approved". Those were first readings of cases already decided, not a week's decisions.
    const grew = {
      every: true,
      byForm: { "I-485": counts(13344, 5253, 379, 99) },
      summaryOf: "2026-11-30",
      summaryFrom: "2026-11-26",
      summaryByForm: { "I-485": counts(190, 77, 4, 0) },
    };
    expect(dueKeys(grew, "I-485", ["every", "m25:I-485"], "2026-11-30")).toEqual(["week:2026-11-30"]);
    const news = blockNews("IOE09362", "I-485", ["week:2026-11-30"], grew);
    expect(news.subject).toBe("IOE09362 since November 26, 2026: 13,344 I-485 cases checked, 39% approved");
    expect(news.lines.join(" ")).not.toMatch(/more approved|more denied/);
    expect(news.lines[0]).toBe(
      "Since November 26, 2026, we've checked 13,154 more of the block's I-485 cases, 13,344 in all: 39% approved, " +
        "379 denied, 99 evidence requests open, 7,613 still waiting. These are first readings of where the block stands, " +
        "so they don't say how many cases moved.",
    );
  });

  it("still counts what moved when the same cases were checked at both points", () => {
    const moved = { ...snap, summaryOf: "2026-11-30", summaryFrom: "2026-11-23", summaryByForm: { "I-765": counts(1002, 400) } };
    expect(blockNews("IOE09366", "I-765", ["week:2026-11-30"], moved).subject).toBe("IOE09366 this week: 120 more approved");
  });

  it("leads with the biggest news, and the highest milestone", () => {
    expect(blockNews("IOE09366", "I-765", ["m25:I-765", "m50:I-765"], snap).subject).toBe("IOE09366 passed 50% approved");
    expect(blockNews("IOE09366", "I-765", ["every", "m50:I-765"], snap).subject).toBe("IOE09366: every number checked");
  });

  it("points someone whose case is at USCIS to their own case, never back to PERM", () => {
    for (const form of ["I-765", "I-485", undefined]) {
      const hrefs = nextSteps(form).map((s) => s.href);
      expect(hrefs.some((h) => /perm/i.test(new URL(h).pathname))).toBe(false);
      expect(hrefs[0]).toMatch(/\/uscis-case-status$/);
    }
  });

  it("gives a block's followers the steps a receipt waiting on that form gets, each link named for what it opens", () => {
    const at = (path: string) => `https://permtracker.app${path}`;
    expect(nextSteps("I-485").map((s) => s.href)).toEqual([
      at("/uscis-case-status"),
      at("/uscis-processing-times/i-485"),
      at("/guides/ead-and-advance-parole-timelines"),
      at("/guides/i485-timeline-each-step"),
    ]);
    // Until Nov 30 2026 the I-765 link promised how long a work permit takes and opened the renewal checker.
    expect(nextSteps("I-765").map((s) => s.href)).toEqual([
      at("/uscis-case-status"),
      at("/uscis-processing-times/i-765"),
      at("/guides/ead-renewal-no-automatic-extension"),
    ]);
    expect(nextSteps(undefined).map((s) => s.href)).toEqual([at("/uscis-case-status"), at("/uscis-processing-times")]);
  });
});

describe("the server's update body", () => {
  it("is refused whole when anything in it is misshapen", () => {
    const good = { block: "IOE09366", every: false, checked: 5, byForm: { "I-765": counts(5, 1) } };
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [good] })).not.toBeNull();
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...good, block: "LIN09999" }] })).toBeNull();
    // A paper block (Nov 29 2026) is a block like any other: 10,000 lockbox numbers, or one day's.
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...good, block: "EAC359021" }, { ...good, block: "SRC35304" }] })).not.toBeNull();
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...good, byForm: { "<b>": counts(5, 1) } }] })).toBeNull();
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...good, byForm: { "I-765": { ...counts(5, 1), total: -1 } } }] })).toBeNull();
    expect(parseBlockUpdate({ asOf: "yesterday", blocks: [] })).toBeNull();
  });

  it("takes the 7 days of approvals running back from its day, and refuses any other run of them", () => {
    const days = (from: number) => Array.from({ length: 7 }, (_, i) => [`2026-11-${from - i}`, i]);
    const block = { block: "IOE09366", every: true, checked: 100_000, byForm: { "I-765": { ...counts(50, 10), days: days(26) } }, days: days(26) };
    const got = parseBlockUpdate({ asOf: "2026-11-26", blocks: [block] })!.blocks[0]!;
    expect(got.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(got.formDays).toEqual({ "I-765": [0, 1, 2, 3, 4, 5, 6] });
    // A post without them still loads.
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...block, days: undefined, byForm: {} }] })!.blocks[0]!.days).toBeUndefined();
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...block, days: days(25) }] })).toBeNull();
    expect(parseBlockUpdate({ asOf: "2026-11-26", blocks: [{ ...block, days: days(26).slice(1) }] })).toBeNull();
  });
});

describe("signing up", () => {
  it("refuses what isn't a block, and stages a real one unconfirmed with one email", async () => {
    const t = createTestContext();
    const { sends } = stub();
    const bad = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", block: "<script>" }),
    });
    expect(bad.status).toBe(400);
    const ok = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "A@Example.com", block: "ioe09366", form: "I-765" }),
    });
    expect(ok.status).toBe(200);
    await finishScheduledNow(t);
    const rows = await t.run(async (ctx) => ctx.db.query("blockAlerts").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "a@example.com", pendingBlock: "IOE09366", pendingForm: "I-765" });
    expect(rows[0]!.confirmedAt).toBeUndefined();
    expect(sends.filter((s) => s.subject.startsWith("Confirm:"))).toHaveLength(1);
  });

  it("takes a paper receipt's block too", async () => {
    const t = createTestContext();
    stub();
    const ok = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "p@example.com", block: "eac269021", form: "I-485" }),
    });
    expect(ok.status).toBe(200);
    await finishScheduledNow(t);
    const rows = await t.run(async (ctx) => ctx.db.query("blockAlerts").collect());
    expect(rows[0]).toMatchObject({ email: "p@example.com", pendingBlock: "EAC269021", pendingForm: "I-485" });
    const ahead = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "p@example.com", block: "eac359021" }),
    });
    expect(ahead.status, "a fiscal year that hasn't started").toBe(400);
  });

  it("goes live only on the confirm page's POST, and a GET changes nothing", async () => {
    const t = createTestContext();
    stub();
    await t.run(async (ctx) =>
      ctx.db.insert("blockAlerts", { email: "b@example.com", block: "IOE09366", pendingBlock: "IOE09366", pendingForm: "I-765", createdAt: Date.now() }),
    );
    const token = await makeUnsubscribeToken("b@example.com", SECRET, "block-confirm");
    const get = await t.fetch(`/block-alert/confirm?token=${encodeURIComponent(token)}`);
    expect(get.status).toBe(200);
    expect((await t.run(async (ctx) => ctx.db.query("blockAlerts").first()))!.confirmedAt).toBeUndefined();
    const post = await t.fetch(`/block-alert/confirm?token=${encodeURIComponent(token)}`, { method: "POST" });
    expect(await post.text()).toContain("You follow IOE09366");
    const row = (await t.run(async (ctx) => ctx.db.query("blockAlerts").first()))!;
    expect(row.confirmedAt).toBeDefined();
    expect(row.pendingBlock).toBeUndefined();
  });
});

describe("the server's update", () => {
  it("is refused without the server's secret", async () => {
    const t = createTestContext();
    stub();
    expect((await update(t, [], null)).status).toBe(401);
    expect((await update(t, [], "wrong")).status).toBe(401);
  });

  it("tells a follower each piece of news once, and only what they follow", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "c@example.com");
    await follow(t, "d@example.com", "IOE09373");
    const first = await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    expect(first.status).toBe(200);
    await finishScheduledNow(t);
    const told = sends.filter((s) => !s.subject.startsWith("Confirm:"));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ to: "c@example.com", subject: "IOE09366: every number checked" });
    expect(told[0]!.text).toContain("/uscis-case-status");
    expect(told[0]!.text).not.toMatch(/app\/perm-/);

    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9100) } }]);
    await finishScheduledNow(t);
    expect(sends.filter((s) => !s.subject.startsWith("Confirm:"))).toHaveLength(1);
  });

  it("keeps a confirmed follow sending while anyone's new ask for the address waits for its confirmation", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "e@example.com");
    // Someone else types the address and asks for another form on the same block: staged, unconfirmed.
    const ask = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "e@example.com", block: "IOE09366", form: "I-485" }),
    });
    expect(ask.status).toBe(200);
    await finishScheduledNow(t);
    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    await finishScheduledNow(t);
    expect(sends.filter((s) => !s.subject.startsWith("Confirm:")).map((s) => s.to)).toEqual(["e@example.com"]);
  });

  it("sends nothing to a follow someone stopped", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "e@example.com");
    const token = await makeUnsubscribeToken("e@example.com", SECRET, "block-unsubscribe");
    const get = await t.fetch(`/block-alert/unsubscribe?token=${encodeURIComponent(token)}`);
    expect(get.status).toBe(200);
    await t.fetch(`/block-alert/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" });
    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    await finishScheduledNow(t);
    expect(sends.filter((s) => !s.subject.startsWith("Confirm:"))).toHaveLength(0);
  });
});

describe("the Monday summary", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts from the Monday before, however many loads came between", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Set before the test database exists: set after it, the first load read the real date.
    vi.setSystemTime(new Date("2026-11-23T13:00:00Z"));
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "g@example.com", "IOE09366", { toldKeys: ["every", "m25:I-765", "m50:I-765"] });
    const load = async (iso: string, approved: number) => {
      vi.setSystemTime(new Date(iso));
      await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, approved) } }]);
      await finishScheduledNow(t);
    };
    await load("2026-11-23T14:00:00Z", 10000); // Monday Nov 23: the week's starting point
    await load("2026-11-27T14:00:00Z", 10500); // Friday
    await load("2026-11-29T23:00:00Z", 10900); // Sunday evening
    await load("2026-11-30T14:00:00Z", 11000); // Monday Nov 30: the summary
    await load("2026-11-30T20:00:00Z", 11100); // a second Monday load sends nothing more
    const told = sends.filter((s) => !s.subject.startsWith("Confirm:"));
    expect(told).toHaveLength(1);
    expect(told[0]!.subject).toBe("IOE09366 this week: 1,000 more approved");
  });
});

describe("the preferences page", () => {
  it("lists a block follow and turns it off by its own row", async () => {
    const t = createTestContext();
    stub();
    const id = await follow(t, "f@example.com");
    const token = await makeUnsubscribeToken("f@example.com", SECRET, "prefs");
    const state = await t.mutation(internal.emailPrefs.stateByToken, { token });
    expect(state?.blockAlerts).toEqual([{ id, block: "IOE09366", form: "I-765", confirmed: true, active: true }]);
    const after = await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "block", id });
    expect(after?.blockAlerts[0]?.active).toBe(false);
  });
});

const DAY_BODY = {
  day: "2026-11-30",
  total: 60931,
  blocks: 151,
  top: [
    { block: "IOE09391", moves: 17650, approved: 1050, denied: 20 },
    { block: "EAC359021", moves: 3, approved: 0, denied: 3 },
    { block: "IOE09387", moves: 2, approved: 0, denied: 0 },
  ],
};

async function dayMoves(t: T, body: unknown, secret: string | null = SERVER) {
  return await t.fetch("/block-day-moves", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify(body),
  });
}

describe("the daily email of the blocks that moved", () => {
  it("signs up through the block form as the daily list, named for what it is in every email and page", async () => {
    const t = createTestContext();
    const { sends } = stub();
    const ok = await t.fetch("/block-alert/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "daily@example.com", block: "daily", source: "blocks-moved" }),
    });
    expect(ok.status).toBe(200);
    await finishScheduledNow(t);
    const row = (await t.run(async (ctx) => ctx.db.query("blockAlerts").first()))!;
    expect(row).toMatchObject({ pendingBlock: "DAILY" });
    const confirm = sends.find((s) => s.subject.startsWith("Confirm:"))!;
    expect(confirm.subject).toBe("Confirm: a daily email of the USCIS receipt blocks that moved");
    expect(confirm.text).toContain("once a day with the USCIS receipt blocks whose cases moved");
    expect(confirm.text).not.toContain("DAILY");
    const token = await makeUnsubscribeToken("daily@example.com", SECRET, "block-confirm");
    const page = await (await t.fetch(`/block-alert/confirm?token=${encodeURIComponent(token)}`)).text();
    expect(page).toContain("once a day with the USCIS receipt blocks whose cases moved");
    const done = await (await t.fetch(`/block-alert/confirm?token=${encodeURIComponent(token)}`, { method: "POST" })).text();
    expect(done).toContain("the daily list of USCIS receipt blocks that moved");
    expect(done).not.toContain("DAILY");
  });

  it("sends each daily follower one email for the day, the most-moved blocks first, and nothing for the same day again", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "daily@example.com", "DAILY", { form: undefined });
    await follow(t, "block@example.com");
    const res = await dayMoves(t, DAY_BODY);
    expect(res.status).toBe(200);
    await finishScheduledNow(t);
    const told = sends.filter((s) => !s.subject.startsWith("Confirm:"));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ to: "daily@example.com", subject: "USCIS receipt blocks: new statuses found on Monday, November 30" });
    expect(told[0]!.text).toContain("That day it found a new status on 60,931 cases, in 151 blocks.");
    expect(told[0]!.text).toContain("IOE09391: 17,650 changed, 1,050 approved, 20 denied");
    expect(told[0]!.text).toContain("EAC359021: 3 changed, 3 denied");
    expect(told[0]!.text).toContain("IOE09387: 2 changed\n");
    expect(told[0]!.text).toContain("/uscis-receipt-blocks#moved-title");
    expect(told[0]!.text.indexOf("IOE09391")).toBeLessThan(told[0]!.text.indexOf("EAC359021"));

    await dayMoves(t, DAY_BODY);
    await finishScheduledNow(t);
    expect(sends.filter((s) => !s.subject.startsWith("Confirm:"))).toHaveLength(1);
  });

  it("sends nothing to a daily follow someone stopped", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "gone@example.com", "DAILY", { form: undefined, unsubscribedAt: Date.now() });
    await dayMoves(t, DAY_BODY);
    await finishScheduledNow(t);
    expect(sends).toHaveLength(0);
  });

  it("is refused without the server's secret, and refused whole when misshapen", async () => {
    const t = createTestContext();
    stub();
    expect((await dayMoves(t, DAY_BODY, null)).status).toBe(401);
    expect((await dayMoves(t, { ...DAY_BODY, day: "Nov 30" })).status).toBe(400);
    expect((await dayMoves(t, { ...DAY_BODY, top: [{ block: "<script>", moves: 1, approved: 0, denied: 0 }] })).status).toBe(400);
    expect((await dayMoves(t, { ...DAY_BODY, top: Array.from({ length: 21 }, () => DAY_BODY.top[0]) })).status).toBe(400);
  });
});

describe("sending a block's news", () => {
  const SNAP = [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }];

  /** Resend refuses every send for good while `refusing` is true, and takes it after. */
  function flakyStub(): { sends: { to: string; subject: string }[]; refusing: { on: boolean } } {
    const sends: { to: string; subject: string }[] = [];
    const refusing = { on: true };
    global.fetch = (async (_url: unknown, init?: { body?: string }) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      if (refusing.on) {
        return new Response(JSON.stringify({ statusCode: 422, name: "validation_error", message: "The request is invalid." }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        });
      }
      sends.push({ to: String(body.to ?? ""), subject: String(body.subject ?? "") });
      return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    return { sends, refusing };
  }

  it("sends a follow its news once when two runs for the block overlap", async () => {
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "twice@example.com");
    await update(t, SNAP);
    // The load's own scheduled run, and two more at the same moment (a second load, a POST sent again).
    await Promise.all([
      t.action(internal.blockAlerts.sendForBlock, { block: "IOE09366" }),
      t.action(internal.blockAlerts.sendForBlock, { block: "IOE09366" }),
    ]);
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.to === "twice@example.com")).toHaveLength(1);
  });

  it("records a failed send where the owner reads, and sends it on the next run", async () => {
    const t = createTestContext();
    const { sends, refusing } = flakyStub();
    await follow(t, "later@example.com");
    await update(t, SNAP);
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.to === "later@example.com")).toHaveLength(0);
    const errors = await t.run(async (ctx) => ctx.db.query("systemErrors").collect());
    expect(errors.some((e) => e.operation === "blockAlerts.sendForBlock")).toBe(true);

    refusing.on = false;
    await t.action(internal.blockAlerts.sendForBlock, { block: "IOE09366" });
    expect(sends.filter((s) => s.to === "later@example.com")).toHaveLength(1);
  });

  it("finishes the day's email for a follower a failed send held back, when the day is posted again", async () => {
    const t = createTestContext();
    const { sends, refusing } = flakyStub();
    await follow(t, "daily-late@example.com", "DAILY", { form: undefined });
    await dayMoves(t, DAY_BODY);
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.to === "daily-late@example.com")).toHaveLength(0);

    // The server posts the same day after its next load: the follower still owed it gets it, once.
    refusing.on = false;
    await dayMoves(t, DAY_BODY);
    await finishScheduledNow(t);
    await dayMoves(t, DAY_BODY);
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.to === "daily-late@example.com")).toHaveLength(1);
  });
});

describe("what's been told, kept", () => {
  it("never forgets a milestone or the block's last number, however many weekly summaries follow", async () => {
    const t = createTestContext();
    stub();
    const weeks = Array.from({ length: 99 }, (_, i) => `week:2025-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}-${i}`);
    const id = await follow(t, "keeper@example.com", "IOE09366", { toldKeys: ["every", "m25:I-765", "m50:I-765", ...weeks] });
    await t.mutation(internal.blockAlerts.recordTold, { id, keys: ["week:2027-01-04"] });
    await t.mutation(internal.blockAlerts.recordTold, { id, keys: ["week:2027-01-11"] });
    const row = await t.run(async (ctx) => ctx.db.get(id));
    expect(row!.toldKeys).toEqual(expect.arrayContaining(["every", "m25:I-765", "m50:I-765", "week:2027-01-11"]));
    expect(row!.toldKeys!.length).toBeLessThanOrEqual(100);
    // So the next load tells nothing old again.
    expect(dueKeys({ every: true, byForm: { "I-765": counts(20000, 11000) } }, "I-765", row!.toldKeys!, null)).toEqual([]);
  });
});

describe("on the free email plan, where a block's news waits for the day's one email", () => {
  it("bundles a block's news for an address that also watches a receipt, as for one that follows two blocks", async () => {
    vi.stubEnv("EMAIL_DAILY_LIMIT", "100");
    const t = createTestContext();
    const { sends } = stub();
    await follow(t, "two-things@example.com");
    await t.run(async (ctx) =>
      ctx.db.insert("uscisWatches", { email: "two-things@example.com", receipt: "IOE0000000005", createdAt: Date.now(), confirmedAt: Date.now() }),
    );
    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    await finishScheduledNow(t);
    expect(sends.filter((s) => s.to === "two-things@example.com"), "it waits for the day's one email").toHaveLength(0);
    const queued = (await t.run(async (ctx) => ctx.db.query("alertOutbox").collect())).filter((r) => r.status === "queued");
    expect(queued).toHaveLength(1);
  });

  it("drops a waiting block email when that one block is turned off on the preferences page", async () => {
    vi.stubEnv("EMAIL_DAILY_LIMIT", "100");
    const t = createTestContext();
    const { sends } = stub();
    const id = await follow(t, "waiting@example.com");
    // Already mailed today, so the news waits in the outbox for tomorrow's email.
    await t.run(async (ctx) =>
      ctx.db.insert("alertRecipients", { email: "waiting@example.com", lastSentDay: easternDayOf(Date.now()), lastSentAt: Date.now(), emailsSent: 1 }),
    );
    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    await finishScheduledNow(t);
    const waiting = async () =>
      (await t.run(async (ctx) => ctx.db.query("alertOutbox").collect())).filter((r) => r.status === "queued");
    expect(await waiting()).toHaveLength(1);

    const token = await makeUnsubscribeToken("waiting@example.com", SECRET, "prefs");
    await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "block", id });
    expect(await waiting()).toHaveLength(0);
    expect(sends.filter((s) => s.to === "waiting@example.com")).toHaveLength(0);
  });
});

describe("the stop link in a block's email", () => {
  it("stops following that one block, as it says, and leaves the address's other blocks", async () => {
    const t = createTestContext();
    const { sends } = stub();
    const here = await follow(t, "two-blocks@example.com", "IOE09366");
    const other = await follow(t, "two-blocks@example.com", "IOE09373");
    await update(t, [{ block: "IOE09366", every: true, checked: 100000, byForm: { "I-765": counts(20000, 9000) } }]);
    await finishScheduledNow(t);
    const mail = sends.find((s) => s.to === "two-blocks@example.com");
    const link = /Stop following IOE09366: (\S+)/.exec(mail!.text)?.[1];
    expect(link).toBeDefined();
    const url = new URL(link!);
    const res = await t.fetch(`${url.pathname}${url.search}`, { method: "POST" });
    expect(res.status).toBe(200);
    const rows = await t.run(async (ctx) => ({ here: await ctx.db.get(here), other: await ctx.db.get(other) }));
    expect(rows.here?.unsubscribedAt).toBeTypeOf("number");
    expect(rows.other?.unsubscribedAt, "the other block keeps its emails").toBeUndefined();
  });
});

describe("a record of each block-news pass", () => {
  const block = [{ block: "IOE09366", every: false, checked: 1000, byForm: { "I-765": counts(1000, 260) } }];
  const passes = (t: T) => t.run(async (ctx) => Object.fromEntries((await ctx.db.query("newsPasses").collect()).map((r) => [r.pass, r])));

  it("is asked for by the load and stamped by the send, and one that dies stays asked for", async () => {
    stub();
    const t = createTestContext();
    await follow(t, "a@example.com");
    await update(t, block);
    const asked = await passes(t);
    expect(asked.email?.ranAt).toBeUndefined();
    expect(asked.telegram, "nobody follows by Telegram, so nothing is owed").toBeUndefined();
    await finishScheduledNow(t);
    const done = await passes(t);
    expect(done.email?.ranAt).toBeGreaterThanOrEqual(done.email!.askedAt);
    expect(done.load?.ranAt).toBeDefined();
  });
});
