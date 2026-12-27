import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../_generated/dataModel";

/**
 * The wage request to PERM match on the two channels besides email (convex/casePushAlertsSweep.ts `sweepMatches`,
 * convex/telegramSend.ts `sweepMatches`): what a browser or a chat following a PERM job's wage request hears once DOL
 * issues the wage, by the email's own rules (convex/lib/pipelineMatch.ts, read through convex/lib/pipelineMatchReads.ts),
 * how its follow outlives the decision until the wage determination expires, and how a follow made on an already
 * decided case ends. Mocked at web-push, Telegram's Bot API (fetch) and the public mirror.
 */

const sendNotification = vi.fn();
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification }));
const query = vi.fn();
vi.mock("../lib/publicMirror", () => ({ one: vi.fn(), query, rows: vi.fn(), placeholders: (n: number) => (n > 0 ? new Array(n).fill("?").join(",") : null) }));

const { settleScheduled, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { matchCaveat } = await import("../lib/matchWords");

type T = ReturnType<typeof createTestContext>;

const WAGE = "P-100-26118-846661";
const OTHER_WAGE = "P-100-26118-846662";
const PERM = "G-100-26286-296040";
const SLUG = "example-systems-inc";
const ORDER = "JO-A-300-26306-000301";
const APPLICATION = "H-300-26313-000302";
/** 2:30 PM EDT on Sep 2 2026: DOL's record showed the wage issued that day. Its determination expires June 30 2027. */
const ISSUED_AT = Date.parse("2026-09-02T18:30:00Z");
const NOW = Date.parse("2026-12-07T17:00:00Z");
const SUB = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } });
const TOKEN = "123456:test-token-not-real";
const CHAT = "4242";

type Perm = {
  case_number: string;
  filing_date: string;
  employer_name: string;
  job_title: string;
};
const permOf = (n: string, filed: string, title = "IT Project Manager Lead"): Perm => ({
  case_number: n,
  filing_date: filed,
  employer_name: "EXAMPLE SYSTEMS INC",
  job_title: title,
});

/** What the mirror holds: DOL's status for each case, the wage requests' records, and the employer's PERMs. */
let mirror: { status: Record<string, { status: string; isFinal: boolean }>; perms: Perm[] };

function answer(sql: string, args: unknown[]): Record<string, unknown>[] {
  const s = sql.replace(/\s+/g, " ");
  const asked = args.map(String);
  if (s.includes("FROM seasonal_case_status WHERE case_number IN") && s.includes("employer_slug")) {
    return asked.map((n) => ({ case_number: n, employer_slug: SLUG, employer_name: "Example Farms", job_title: "Farmworker", current_status: mirror.status[n]!.status, filing_date: "2026-11-02" }));
  }
  if (s.includes("FROM seasonal_case_events")) return asked.filter((n) => mirror.status[n]!.isFinal).map((n) => ({ case_number: n, seen: Date.parse("2026-11-10T18:00:00Z") }));
  if (s.includes("job_order_number = ?")) return asked[asked.length - 1] === ORDER ? [permOf(APPLICATION, "2026-11-09", "Farmworker")] : [];
  if (s.includes("current_status") && !s.includes("employer_slug")) {
    return asked.filter((n) => mirror.status[n]).map((n) => ({ case_number: n, current_status: mirror.status[n]!.status, is_final: mirror.status[n]!.isFinal ? 1 : 0 }));
  }
  if (s.includes("FROM pwd_case_status")) {
    return asked.filter((n) => n.startsWith("P-100")).map((n) => ({ case_number: n, employer_slug: SLUG, employer_name: "Example Systems, Inc.", job_title: "IT Project Manager Lead" }));
  }
  if (s.includes("FROM pwd_case_events")) return asked.filter((n) => n.startsWith("P-100")).map((n) => ({ case_number: n, seen: ISSUED_AT }));
  if (s.includes("FROM perm_live_recent")) {
    const since = asked[asked.length - 1]!;
    return mirror.perms.filter((p) => p.filing_date >= since).sort((a, b) => b.filing_date.localeCompare(a.filing_date));
  }
  return [];
}

type Call = { method: string; body: Record<string, unknown> };
let telegram: Call[] = [];
let telegramStatus = 200;
function telegramFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input instanceof Request ? input.url : input);
  const m = /^https:\/\/api\.telegram\.org\/bot[^/]+\/(\w+)$/.exec(url);
  if (!m) return Promise.reject(new Error(`unexpected fetch ${url}`));
  telegram.push({ method: m[1]!, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {} });
  const ok = telegramStatus === 200;
  return Promise.resolve(
    new Response(JSON.stringify(ok ? { ok: true, result: true } : { ok: false, error_code: telegramStatus, description: "stubbed" }), {
      status: telegramStatus,
      headers: { "Content-Type": "application/json" },
    }),
  );
}
const messages = () => telegram.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201 });
  mirror = {
    status: { [WAGE]: { status: "DETERMINATION ISSUED", isFinal: true } },
    perms: [permOf("G-100-26244-111111", "2026-09-01"), permOf(PERM, "2026-10-13"), permOf("G-100-26286-296041", "2026-10-13", "Accountant")],
  };
  query.mockReset();
  query.mockImplementation(async (statements: { sql: string; args?: unknown[] }[]) => statements.map((st) => answer(st.sql, st.args ?? [])));
  telegram = [];
  telegramStatus = 200;
  vi.stubGlobal("fetch", vi.fn(telegramFetch));
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
});

afterEach(async () => {
  await settleScheduled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const pushRow = (t: T, caseNumber = WAGE, extra: { lastSeenStatus?: string; endpointHash?: string; toldPerms?: string[] } = {}) =>
  t.run(async (ctx) =>
    ctx.db.insert("caseStatusPushAlerts", {
      caseNumber,
      subscription: SUB,
      endpointHash: extra.endpointHash ?? "0".repeat(64),
      ...(extra.lastSeenStatus === undefined ? {} : { lastSeenStatus: extra.lastSeenStatus }),
      ...(extra.toldPerms ? { toldPerms: extra.toldPerms } : {}),
      createdAt: Date.now(),
      failures: 0,
    }),
  );
const chatFollow = (t: T, caseNumber = WAGE, lastSeenStatus: string | null = "DETERMINATION ISSUED", chatId = CHAT) =>
  t.run(async (ctx) =>
    ctx.db.insert("telegramFollows", { chatId, kind: "case", caseNumber, ...(lastSeenStatus ? { lastSeenStatus } : {}), createdAt: Date.now(), failures: 0 }),
  );
/** A row as the sweeps left it. */
const get = (t: T, id: Id<"caseStatusPushAlerts"> | Id<"telegramFollows">) => t.run(async (ctx) => ctx.db.get(id));
const pushed = () => sendNotification.mock.calls.map((c) => JSON.parse(String(c[1])) as { title: string; body: string; url: string; tag: string });

describe("a browser following a wage request, once DOL issues the wage", () => {
  it("is told about a PERM that may follow it, once, in the email's rules, and stays open", async () => {
    const t = createTestContext();
    const id = await pushRow(t, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });

    const res = await t.action(internal.casePushAlertsSweep.sweepMatches, {});

    expect(res).toMatchObject({ looked: 1, sent: 1, ended: 0, failed: 0 });
    const [p] = pushed();
    expect(p!.title).toBe("A PERM application that may be yours");
    expect(p!.url).toContain(PERM);
    // Filed before the wage, or for another job title: never told.
    expect(JSON.stringify(pushed())).not.toContain("G-100-26244-111111");
    expect(JSON.stringify(pushed())).not.toContain("G-100-26286-296041");
    const row = (await get(t, id)) as { toldPerms?: string[]; closedAt?: number };
    expect(row.toldPerms).toEqual([PERM]);
    expect(row.closedAt).toBeUndefined();

    // The next run has nothing new to say.
    await t.action(internal.casePushAlertsSweep.sweepMatches, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("is told nothing about a PERM the browser already watches, or one it was told about for another wage request", async () => {
    const t = createTestContext();
    await pushRow(t, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });
    await pushRow(t, PERM, { lastSeenStatus: "ANALYST REVIEW" });
    expect((await t.action(internal.casePushAlertsSweep.sweepMatches, {})).sent).toBe(0);

    const t2 = createTestContext();
    await pushRow(t2, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });
    await pushRow(t2, OTHER_WAGE, { lastSeenStatus: "DETERMINATION ISSUED", toldPerms: [PERM] });
    expect((await t2.action(internal.casePushAlertsSweep.sweepMatches, {})).sent).toBe(0);
  });

  it("says nothing when the employer filed more than three for the title", async () => {
    const t = createTestContext();
    await pushRow(t, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });
    mirror.perms = [1, 2, 3, 4].map((i) => permOf(`G-100-2629${i}-111111`, `2026-10-1${i}`));
    expect((await t.action(internal.casePushAlertsSweep.sweepMatches, {})).sent).toBe(0);
  });

  it("ends once the wage determination expires, quietly", async () => {
    vi.setSystemTime(Date.parse("2027-07-01T16:00:00Z"));
    const t = createTestContext();
    const id = await pushRow(t, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });
    const res = await t.action(internal.casePushAlertsSweep.sweepMatches, {});
    expect(res).toMatchObject({ ended: 1, sent: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
    expect(((await get(t, id)) as { closedAt?: number }).closedAt).toBeTypeOf("number");
  });

  it("puts a PERM back when its notification fails, and tells it at the next run", async () => {
    const t = createTestContext();
    const id = await pushRow(t, WAGE, { lastSeenStatus: "DETERMINATION ISSUED" });
    sendNotification.mockRejectedValueOnce(Object.assign(new Error("push service down"), { statusCode: 503 }));
    expect((await t.action(internal.casePushAlertsSweep.sweepMatches, {})).failed).toBe(1);
    expect(((await get(t, id)) as { toldPerms?: string[] }).toldPerms).toEqual([]);
    expect((await t.action(internal.casePushAlertsSweep.sweepMatches, {})).sent).toBe(1);
  });
});

describe("a browser's wage request follow, through the case sweep", () => {
  it("tells the issued wage, then stays open telling no status, and leaves the 5-minute list", async () => {
    const t = createTestContext();
    const id = await pushRow(t, WAGE, { lastSeenStatus: "IN PROCESS" });
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(pushed()[0]!.body).toContain("DETERMINATION ISSUED");
    expect(((await get(t, id)) as { closedAt?: number }).closedAt, "an issued wage keeps looking for its PERM").toBeUndefined();

    // A later move of the wage request isn't told: its status alerts stopped at the decision.
    mirror.status[WAGE] = { status: "REDETERMINATION REQUESTED", isFinal: false };
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect((await t.query(internal.watchedCases.watchedCaseNumbers, {})).caseNumbers).not.toContain(WAGE);
  });

  it("ends a follow made on a case DOL had already decided, at the next check, and keeps an issued wage request's", async () => {
    const t = createTestContext();
    mirror.status["G-100-26100-111111"] = { status: "CERTIFIED", isFinal: true };
    const decided = await pushRow(t, "G-100-26100-111111", { endpointHash: "1".repeat(64) });
    const issued = await pushRow(t, WAGE, { endpointHash: "2".repeat(64) });
    await t.action(internal.casePushAlertsSweep.sweep, {});
    expect(sendNotification).not.toHaveBeenCalled();
    expect(((await get(t, decided)) as { closedAt?: number }).closedAt).toBeTypeOf("number");
    const kept = (await get(t, issued)) as { closedAt?: number; lastSeenStatus?: string };
    expect(kept.closedAt).toBeUndefined();
    expect(kept.lastSeenStatus).toBe("DETERMINATION ISSUED");
    // And the match sweep then has it.
    expect((await t.action(internal.casePushAlertsSweep.sweepMatches, {})).sent).toBe(1);
  });
});

describe("a Telegram chat following a wage request, once DOL issues the wage", () => {
  it("gets one message a PERM, charged against the day's sends, in the email's words", async () => {
    const t = createTestContext();
    const id = await chatFollow(t);
    mirror.perms.push(permOf("G-100-26300-555555", "2026-10-27"));

    const res = await t.action(internal.telegramSend.sweepMatches, {});

    expect(res).toMatchObject({ looked: 1, sent: 2, ended: 0 });
    const texts = messages();
    expect(texts[0]).toContain("G-100-26300-555555, filed October 27, 2026");
    expect(texts[1]).toContain(`${PERM}, filed October 13, 2026`);
    expect(texts[0]).toContain(matchCaveat(WAGE));
    const charged = await t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((r) => r.action === "telegram-send-global"));
    expect(charged).toHaveLength(2);
    expect(((await get(t, id)) as { toldPerms?: string[] }).toldPerms?.sort()).toEqual([PERM, "G-100-26300-555555"].sort());

    await t.action(internal.telegramSend.sweepMatches, {});
    expect(messages()).toHaveLength(2);
  });

  it("ends once the wage determination expires", async () => {
    vi.setSystemTime(Date.parse("2027-07-01T16:00:00Z"));
    const t = createTestContext();
    const id = await chatFollow(t);
    expect((await t.action(internal.telegramSend.sweepMatches, {})).ended).toBe(1);
    expect(messages()).toHaveLength(0);
    expect(((await get(t, id)) as { closedAt?: number }).closedAt).toBeTypeOf("number");
  });

  it("puts a failed message back for the next run", async () => {
    const t = createTestContext();
    const id = await chatFollow(t);
    telegramStatus = 500;
    expect((await t.action(internal.telegramSend.sweepMatches, {})).failed).toBe(1);
    expect(((await get(t, id)) as { toldPerms?: string[]; failures: number }).toldPerms).toEqual([]);
    telegramStatus = 200;
    expect((await t.action(internal.telegramSend.sweepMatches, {})).sent).toBe(1);
  });
});

describe("a browser and a chat following a job order DOL hasn't approved", () => {
  const follows = async (t: T, status: string) => {
    mirror.status[ORDER] = { status, isFinal: status === "APPROVED" };
    return [await pushRow(t, ORDER, { lastSeenStatus: status }), await chatFollow(t, ORDER, status)] as const;
  };
  const run = async (t: T) => [await t.action(internal.casePushAlertsSweep.sweepMatches, {}), await t.action(internal.telegramSend.sweepMatches, {})];

  it("hear of its application once, and still of the approval after it", async () => {
    const t = createTestContext();
    await follows(t, "AVAILABLE FOR 9142A LINKING");
    for (const res of await run(t)) expect(res).toMatchObject({ looked: 1, sent: 1, ended: 0 });
    expect(pushed()[0]!.title).toBe("An H-2A application filed on your job order");
    expect(pushed()[0]!.body).toContain(`${ORDER} was submitted on November 2, 2026.`);
    expect(messages()[0]).toContain(`${APPLICATION}, filed November 9, 2026`);
    for (const res of await run(t)) expect(res.sent).toBe(0);

    mirror.status[ORDER] = { status: "APPROVED", isFinal: true };
    await t.action(internal.casePushAlertsSweep.sweep, {});
    await t.action(internal.telegramSend.sweepCases, {});
    expect(pushed()[1]!.body).toContain("APPROVED");
    expect(messages()[1]).toContain("DOL has approved this job order");
  });

  it("stay open past the 90 days while its status can still move, and end once DOL has approved it", async () => {
    vi.setSystemTime(Date.parse("2027-02-15T17:00:00Z"));
    for (const [status, ended] of [["IN PROCESS", 0], ["APPROVED", 1]] as const) {
      const t = createTestContext();
      const ids = await follows(t, status);
      for (const res of await run(t)) expect(res, status).toMatchObject({ sent: 0, ended });
      for (const id of ids) expect(((await get(t, id)) as { closedAt?: number }).closedAt !== undefined, status).toBe(ended === 1);
    }
  });
});

describe("a Telegram wage request follow, through the case sweep", () => {
  it("tells the issued wage and what comes next, then stays open; a decided PERM case followed late ends", async () => {
    const t = createTestContext();
    const wage = await chatFollow(t, WAGE, "IN PROCESS");
    mirror.status["G-100-26100-111111"] = { status: "DENIED", isFinal: true };
    const late = await chatFollow(t, "G-100-26100-111111", null, "4343");
    await t.action(internal.telegramSend.sweepCases, {});
    expect(messages(), JSON.stringify(telegram)).toHaveLength(1);
    expect(messages()[0]).toContain("a PERM application that may follow it");
    expect(((await get(t, wage)) as { closedAt?: number }).closedAt).toBeUndefined();
    expect(((await get(t, late)) as { closedAt?: number }).closedAt, "decided before it was followed: nothing to tell").toBeTypeOf("number");
    expect((await t.query(internal.watchedCases.watchedCaseNumbers, {})).caseNumbers).not.toContain(WAGE);
  });
});
