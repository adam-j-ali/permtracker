/**
 * The DOL live-status watch for a saved case (convex/appCaseWatch.ts).
 *
 * Phase 1 of the in-app predictive layer: a saved case with a DOL number
 * watches itself through the SAME 5-minute sweep the public email alerts use,
 * records DOL's live status on the case WITHOUT ever touching the attorney's
 * own stage, and raises an in-app notification on a real change (an email only
 * by the user's own preference).
 *
 * The mirror is stubbed through `global.fetch`, exactly as caseAlerts.test.ts
 * does: the sweep reads the public DOL mirror over Hrana, so the fixture is a
 * map of case number to its current row.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext, createAuthenticatedContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile } from "../lib/userDefaults";

const originalFetch = global.fetch;

/** Which status table holds a number. Re-derived, never imported (the control). */
function tableOf(caseNumber: string): string {
  if (/^P-\d{3}-/.test(caseNumber)) return "pwd_case_status";
  if (/^I-\d{3}-/.test(caseNumber)) return "lca_case_status";
  if (/^[HC]-\d{3}-/.test(caseNumber)) return "seasonal_case_status";
  return "perm_case_status";
}

/** One Hrana cell. Integers travel as strings, as libSQL sends them. */
function cellOf(v: string | number | null) {
  if (v === null) return { type: "null" };
  if (typeof v === "number") return { type: "integer", value: String(v) };
  return { type: "text", value: v };
}

function hranaResult(rows: Record<string, string | number | null>[]) {
  const cols = rows.length > 0 ? Object.keys(rows[0]!) : ["case_number", "current_status", "is_final"];
  return {
    type: "ok",
    response: {
      type: "execute",
      result: {
        cols: cols.map((name) => ({ name })),
        rows: rows.map((r) => cols.map((c) => cellOf(r[c] ?? null))),
      },
    },
  };
}

/** The mirror the sweep reads: case number to its current row. Tests set it. */
let MIRROR: Map<string, { status: string; isFinal: boolean; submitted?: string; filed?: string }> = new Map();

function installFetch() {
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    const href = String(url);
    if (href.includes("/v2/pipeline")) {
      const body = JSON.parse(init?.body ?? "{}") as {
        requests: { type: string; stmt?: { sql: string } }[];
      };
      const results = body.requests.map((req) => {
        if (req.type !== "execute" || !req.stmt) {
          return { type: "ok", response: { type: "close" } };
        }
        const table = /FROM ((?:perm|pwd|lca|seasonal)_case_status)\b/.exec(req.stmt.sql.replace(/\s+/g, " "))?.[1];
        const rows: Record<string, string | number | null>[] = [];
        for (const [num, row] of MIRROR) {
          if (table && tableOf(num) !== table) continue;
          rows.push({ case_number: num, current_status: row.status, is_final: row.isFinal ? 1 : 0, submitted_date: row.submitted ?? null, filing_date: row.filed ?? null });
        }
        return hranaResult(rows);
      });
      return { ok: true, status: 200, json: async () => ({ results }) } as unknown as Response;
    }
    // Anything else (a scheduled email through Resend) gets a benign answer so
    // a background send cannot throw into the test.
    return { ok: true, status: 200, json: async () => ({ id: "test-email" }), text: async () => "{}" } as unknown as Response;
  }) as typeof fetch;
}

beforeEach(() => {
  MIRROR = new Map();
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  installFetch();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

type T = ReturnType<typeof createTestContext>;

async function makeUser(t: T, email = `u-${Math.random().toString(36).slice(2)}@example.com`) {
  return await t.run(async (ctx) => ctx.db.insert("users", { name: "Attorney", email }));
}

async function makeCase(
  t: T,
  userId: Id<"users">,
  overrides: Record<string, unknown> = {},
): Promise<Id<"cases">> {
  const now = Date.now();
  return await t.run(async (ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "ACME Robotics",
      positionTitle: "Software Engineer",
      beneficiaryIdentifier: "A. Nguyen",
      caseNumber: "G-100-26100-111111",
      caseStatus: "recruitment",
      progressStatus: "working",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: true,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      createdAt: now,
      updatedAt: now,
      ...overrides,
    }),
  );
}

async function makeProfile(t: T, userId: Id<"users">, overrides: Record<string, unknown> = {}) {
  return await t.run(async (ctx) =>
    ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), ...overrides }),
  );
}

const sweep = (t: T) => t.action(internal.appCaseWatch.sweepAppCaseStatuses, {});
const getCase = (t: T, id: Id<"cases">) => t.run(async (ctx) => ctx.db.get(id));
const notifications = (t: T) => t.run(async (ctx) => ctx.db.query("notifications").collect());
const watchedNumbers = (t: T) =>
  t.query(internal.watchedCases.watchedCaseNumbers, {}).then((r) => r.caseNumbers);

describe("the saved case joins the watched set", () => {
  it("includes a saved case's number, and excludes one with watch off", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: "G-100-26100-111111" });
    await makeCase(t, u, { caseNumber: "G-100-26100-222222", watchEnabled: false });

    const nums = await watchedNumbers(t);
    expect(nums).toContain("G-100-26100-111111");
    expect(nums).not.toContain("G-100-26100-222222");
  });

  it("keeps watching a DOL number on a case whose category needs no labor certification: the PERM often runs beside it", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", ebCategory: "EB-2-NIW" });
    await makeCase(t, u, { caseNumber: "P-100-26100-222222", ebCategory: "EB-1A" });

    expect([...(await watchedNumbers(t))].sort()).toEqual(["G-100-26100-111111", "P-100-26100-222222"]);
  });

  it("excludes a sample case, a deleted case, and a non-DOL number", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", isSample: true });
    await makeCase(t, u, { caseNumber: "G-100-26100-222222", deletedAt: Date.now() });
    await makeCase(t, u, { caseNumber: "INTERNAL-REF-9" });

    expect(await watchedNumbers(t)).toEqual([]);
  });

  it("excludes every saved case when the account's global switch is off", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeProfile(t, u, { watchSavedCases: false });
    await makeCase(t, u, { caseNumber: "G-100-26100-111111" });

    expect(await watchedNumbers(t)).not.toContain("G-100-26100-111111");
  });
});

describe("the sweep keeps the day DOL's record says a number was filed", () => {
  // Day 100 of 2026 is April 10 in the number (UTC); 9:30 PM Eastern the evening before is April 9.
  const N = "G-100-26100-111111";
  const evening = { status: "ANALYST REVIEW", isFinal: false, submitted: "2026-04-10T01:30:00", filed: "2026-04-10" };

  it("takes the Eastern day at the first look, and leaves the person's own date alone", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const blank = await makeCase(t, u, { caseNumber: N });
    const typed = await makeCase(t, u, { caseNumber: N, eta9089FilingDate: "2026-04-08" });
    MIRROR.set(N, evening);
    await sweep(t);
    expect((await getCase(t, blank))?.dolFiledOn).toBe("2026-04-09");
    expect((await getCase(t, blank))?.eta9089FilingDate).toBeUndefined();
    expect((await getCase(t, typed))?.eta9089FilingDate).toBe("2026-04-08");
  });

  it("reads a winter evening an hour further from UTC", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26015-111111" });
    MIRROR.set("G-100-26015-111111", { ...evening, submitted: "2026-01-15T00:30:00", filed: "2026-01-15" });
    await sweep(t);
    expect((await getCase(t, c))?.dolFiledOn).toBe("2026-01-14");
  });

  it("writes nothing while DOL has no answer", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: N });
    await sweep(t);
    expect((await getCase(t, c))?.dolFiledOn).toBeUndefined();
  });

  it("takes it silently for a new case whose status was noted as it was added, and when an older one moves", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
      const t = createTestContext();
      const u = await makeUser(t);
      const older = await makeCase(t, u, { caseNumber: N, liveStatus: "ANALYST REVIEW" });
      vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
      const fresh = await makeCase(t, u, { caseNumber: N, liveStatus: "ANALYST REVIEW" });
      MIRROR.set(N, evening);
      await sweep(t);
      expect((await getCase(t, fresh))?.dolFiledOn).toBe("2026-04-09");
      expect((await getCase(t, older))?.dolFiledOn).toBeUndefined();
      expect(await notifications(t)).toHaveLength(0);
      MIRROR.set(N, { ...evening, status: "RFI ISSUED" });
      await sweep(t);
      expect((await getCase(t, older))?.dolFiledOn).toBe("2026-04-09");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the sweep records DOL's status without touching the firm's stage", () => {
  it("the first sighting sets a silent baseline and notifies no one", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111" });
    MIRROR.set("G-100-26100-111111", { status: "ANALYST REVIEW", isFinal: false });

    const res = await sweep(t);
    expect(res).toMatchObject({ seeded: 1, changed: 0, notified: 0, emailed: 0 });

    const doc = await getCase(t, c);
    expect(doc?.liveStatus).toBe("ANALYST REVIEW");
    expect(doc?.liveStatusSeenAt).toBeGreaterThan(0);
    // A first look isn't a move: no change time, so an RFI seen this way has no known start (caseStepEstimate rfiDayOf).
    expect(doc?.liveStatusChangedAt).toBeUndefined();
    expect(await notifications(t)).toHaveLength(0);
  });

  it("a move into RFI keeps the time it was seen, the RFI clock's start", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    MIRROR.set("G-100-26100-111111", { status: "RFI ISSUED", isFinal: false });

    await sweep(t);
    const doc = await getCase(t, c);
    expect(doc?.liveStatus).toBe("RFI ISSUED");
    expect(doc?.liveStatusChangedAt).toBeGreaterThan(0);
    expect(doc?.liveStatusChangedAt).toBe(doc?.liveStatusSeenAt);
  });

  it("a real change is written to liveStatus, never to caseStatus or progressStatus", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, {
      caseNumber: "G-100-26100-111111",
      caseStatus: "recruitment",
      progressStatus: "working",
      progressStatusOverride: true,
      liveStatus: "ANALYST REVIEW",
    });
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED", isFinal: true });

    const res = await sweep(t);
    expect(res).toMatchObject({ seeded: 0, changed: 1, notified: 1, emailed: 0 });

    const doc = await getCase(t, c);
    expect(doc?.liveStatus).toBe("CERTIFIED");
    expect(doc?.liveStatusIsFinal).toBe(true);
    // THE CRUX: the firm's own bookkeeping is untouched.
    expect(doc?.caseStatus).toBe("recruitment");
    expect(doc?.progressStatus).toBe("working");
    expect(doc?.progressStatusOverride).toBe(true);

    const notes = await notifications(t);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: "status_change", caseId: c });
    expect(notes[0]!.message).toContain("CERTIFIED");
  });

  it("does not notify when DOL's status has not moved since we last recorded it", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    MIRROR.set("G-100-26100-111111", { status: "ANALYST REVIEW", isFinal: false });

    const res = await sweep(t);
    expect(res).toMatchObject({ seeded: 0, changed: 0, notified: 0 });
    expect(await notifications(t)).toHaveLength(0);
  });

  it("two sweeps on the same change notify exactly once (idempotent on the case)", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED", isFinal: true });

    await sweep(t);
    const second = await sweep(t);
    expect(second).toMatchObject({ changed: 0, notified: 0 });
    expect(await notifications(t)).toHaveLength(1);
  });

  it("records a certification lapsing on its own clock without a notification or an email", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeProfile(t, u, { emailStatusUpdates: true });
    const id = await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "CERTIFIED", liveStatusIsFinal: true });
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED - EXPIRED", isFinal: true });

    await sweep(t);
    expect(await notifications(t)).toHaveLength(0);
    expect((await getCase(t, id))?.liveStatus).toBe("CERTIFIED - EXPIRED");
  });

  it("leaves a case the mirror does not hold alone", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111" });
    // MIRROR empty: a recent filing sits outside it for weeks.
    const res = await sweep(t);
    expect(res).toMatchObject({ seeded: 0, changed: 0, notified: 0 });
    expect((await getCase(t, c))?.liveStatus).toBeUndefined();
  });
});

describe("an H-1B's LCA and a seasonal case's certification are watched like a PERM number", () => {
  const LCA = "I-200-26300-111111";

  it("reads the LCA of an H-1B and the certification of an H-2A, each once, by the case's own number first", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeCase(t, u, { caseNumber: undefined, caseType: "h1b", lcaCaseNumber: LCA });
    await makeCase(t, u, { caseNumber: undefined, caseType: "h2a", h2CaseNumber: "H-300-26300-222222" });
    await makeCase(t, u, { caseNumber: "G-100-26100-333333", caseType: "h1b", lcaCaseNumber: "I-200-26300-444444" });
    await makeCase(t, u, { caseNumber: undefined, lcaCaseNumber: "I-200-26300-555555", watchEnabled: false });
    const { rows } = await t.query(internal.appCaseWatch.watchableCases, {});
    expect(rows.map((r) => r.caseNumber)).toEqual(["G-100-26100-333333", LCA, "H-300-26300-222222"]);
    expect(rows.filter((r) => r.wantsCertificationDay).map((r) => r.caseNumber)).toEqual(["G-100-26100-333333"]);
  });

  it("the first look is silent, then a certification is told once, naming the LCA", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeProfile(t, u, { emailStatusUpdates: true });
    const c = await makeCase(t, u, { caseNumber: undefined, caseType: "h1b", lcaCaseNumber: LCA });
    MIRROR = new Map([[LCA, { status: "IN PROCESS", isFinal: false }]]);
    await sweep(t);
    expect(await notifications(t)).toHaveLength(0);
    MIRROR = new Map([[LCA, { status: "CERTIFIED", isFinal: true }]]);
    await sweep(t);
    await sweep(t);
    expect(await notifications(t)).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.get(c)))?.liveStatus).toBe("CERTIFIED");
    const mails = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("sendStatusChangeEmail")),
    );
    expect(mails.map((m) => (m.args[0] as { caseNumber?: string }).caseNumber)).toEqual([LCA]);
  });

  it("no second email to someone already following the LCA by email", async () => {
    const t = createTestContext();
    const u = await makeUser(t, "follows@example.com");
    await makeProfile(t, u, { emailNotificationsEnabled: true, emailStatusUpdates: true });
    await makeCase(t, u, { caseNumber: undefined, caseType: "h1b", lcaCaseNumber: LCA, liveStatus: "IN PROCESS" });
    await t.run((ctx) =>
      ctx.db.insert("caseStatusAlerts", { email: "follows@example.com", caseNumber: LCA, createdAt: Date.now(), confirmedAt: Date.now() }),
    );
    MIRROR = new Map([[LCA, { status: "CERTIFIED", isFinal: true }]]);
    expect((await sweep(t)).emailed).toBe(0);
  });

  it("another LCA number starts the watch over", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t, "Attorney");
    const c = await makeCase(t, auth.userId, { caseNumber: undefined, caseType: "h1b", lcaCaseNumber: LCA, liveStatus: "CERTIFIED", liveStatusIsFinal: true });
    await auth.ctx.mutation(api.cases.update, { id: c, lcaCaseNumber: "I-200-26300-999999" });
    const after = await t.run((ctx) => ctx.db.get(c));
    expect(after?.liveStatus).toBeUndefined();
    expect(after?.liveStatusIsFinal).toBeUndefined();
  });
});

describe("email is in-app-first, and deduped against a public subscription", () => {
  it("schedules an email only when the account opted into status emails", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeProfile(t, u, { emailStatusUpdates: true });
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED", isFinal: true });

    const res = await sweep(t);
    expect(res).toMatchObject({ changed: 1, notified: 1, emailed: 1 });
    // Drain the scheduled email against the benign fetch so it cannot leak.
    await t.finishInProgressScheduledFunctions();
  });

  it("a watch-off case is skipped by the sweep entirely", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, {
      caseNumber: "G-100-26100-111111",
      watchEnabled: false,
      liveStatus: "ANALYST REVIEW",
    });
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED", isFinal: true });

    const res = await sweep(t);
    expect(res).toMatchObject({ checked: 0, seeded: 0, changed: 0, notified: 0 });
    // Untouched: its old liveStatus stands and no notification was raised.
    expect((await getCase(t, c))?.liveStatus).toBe("ANALYST REVIEW");
    expect(await notifications(t)).toHaveLength(0);
  });

  it("does NOT email when the owner is already a confirmed public subscriber on this number", async () => {
    const t = createTestContext();
    const email = "owner@example.com";
    const u = await makeUser(t, email);
    await makeProfile(t, u, { emailStatusUpdates: true });
    await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    await t.run(async (ctx) =>
      ctx.db.insert("caseStatusAlerts", {
        email,
        caseNumber: "G-100-26100-111111",
        createdAt: Date.now(),
        confirmedAt: Date.now(),
      }),
    );
    MIRROR.set("G-100-26100-111111", { status: "CERTIFIED", isFinal: true });

    const res = await sweep(t);
    // The in-app notification still fires; the email is left to the public path.
    expect(res).toMatchObject({ changed: 1, notified: 1, emailed: 0 });
    expect(await notifications(t)).toHaveLength(1);
  });
});

describe("the per-case watch toggle (cases.setWatchEnabled)", () => {
  it("sets watchEnabled and refuses a case the caller does not own", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const caseId = await makeCase(t, owner.userId, { caseNumber: "G-100-26100-111111" });

    // Owner turns the watch off, then back on.
    await owner.ctx.mutation(api.cases.setWatchEnabled, { id: caseId, enabled: false });
    expect((await t.run((ctx) => ctx.db.get(caseId)))?.watchEnabled).toBe(false);
    await owner.ctx.mutation(api.cases.setWatchEnabled, { id: caseId, enabled: true });
    expect((await t.run((ctx) => ctx.db.get(caseId)))?.watchEnabled).toBe(true);

    // A different account cannot touch it.
    const other = await createAuthenticatedContext(t, "Other");
    await expect(
      other.ctx.mutation(api.cases.setWatchEnabled, { id: caseId, enabled: false }),
    ).rejects.toThrow();
  });

  it("isn't an edit of the case: its last-changed time stays, so a waiting chat card still applies", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const caseId = await makeCase(t, owner.userId, { updatedAt: 1_000 });
    await owner.ctx.mutation(api.cases.setWatchEnabled, { id: caseId, enabled: false });
    expect((await getCase(t, caseId))?.updatedAt).toBe(1_000);
  });
});

describe("overlapping runs (recordLiveChange)", () => {
  // Two sweeps can read the same case before either writes: one sees ANALYST REVIEW move to RFI ISSUED, the next
  // (minutes later, after DOL moved it again) sees CERTIFIED. Whichever lands second must not announce a move from
  // a status the case no longer holds ("ANALYST REVIEW to CERTIFIED" after "ANALYST REVIEW to RFI ISSUED").
  const change = (t: T, caseId: Id<"cases">, previousStatus: string, status: string) =>
    t.mutation(internal.appCaseWatch.recordLiveChange, {
      caseId,
      previousStatus,
      status,
      isFinal: status === "CERTIFIED",
    });

  it.each([
    ["RFI ISSUED", "CERTIFIED"],
    ["CERTIFIED", "RFI ISSUED"],
  ])("records the first of two changes from one reading (%s, then %s) and refuses the second", async (first, second) => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });

    expect(await change(t, c, "ANALYST REVIEW", first)).toMatchObject({ changed: true, notified: true });
    expect(await change(t, c, "ANALYST REVIEW", second)).toEqual({ changed: false, notified: false, emailed: false });

    expect((await getCase(t, c))?.liveStatus).toBe(first);
    const notes = await notifications(t);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.message).toContain(`moved from ANALYST REVIEW to ${first}`);
  });

  it("still records a change read from the status the case holds", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111", liveStatus: "ANALYST REVIEW" });
    await change(t, c, "ANALYST REVIEW", "RFI ISSUED");
    expect(await change(t, c, "RFI ISSUED", "CERTIFIED")).toMatchObject({ changed: true, notified: true });
    expect((await getCase(t, c))?.liveStatus).toBe("CERTIFIED");
    expect(await notifications(t)).toHaveLength(2);
  });
});

describe("the watchable read is bounded (collectWatchableCases)", () => {
  const SOURCE = Object.values(
    import.meta.glob("../appCaseWatch.ts", { query: "?raw", import: "default", eager: true }),
  )[0] as string;

  it("reads live cases through the index that leads with deletedAt, never the whole number index", () => {
    const body = SOURCE.slice(SOURCE.indexOf("export async function collectWatchableCases"));
    const fn = body.slice(0, body.indexOf("\n}\n"));
    expect(fn.length).toBeGreaterThan(200);
    expect(fn).toMatch(
      /withIndex\("by_deletedAt_caseNumber", \(q\) =>\s*q\.eq\("deletedAt", undefined\)\.gte\("caseNumber", ""\)/,
    );
    expect(fn).not.toContain('"by_case_number"');
  });

  it("returns the same live cases as before: no deleted, sample, numberless or non-DOL case", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const live1 = await makeCase(t, u, { caseNumber: "G-100-26100-111111" });
    await makeCase(t, u, { caseNumber: "G-100-26100-222222", deletedAt: Date.now() });
    await makeCase(t, u, { caseNumber: "G-100-26100-333333", isSample: true });
    await makeCase(t, u, { caseNumber: undefined });
    await makeCase(t, u, { caseNumber: "" });
    await makeCase(t, u, { caseNumber: "INTERNAL-REF-9" });
    const live2 = await makeCase(t, u, {
      caseNumber: "P-100-26100-444444",
      isSample: false,
      liveStatus: "IN PROCESS",
    });

    const res = await t.query(internal.appCaseWatch.watchableCases, {});
    expect(res.capped).toBe(false);
    expect(res.rows).toEqual([
      { caseId: live1, userId: u, caseNumber: "G-100-26100-111111", liveStatus: undefined, wantsCertificationDay: true, wantsFiledDay: true },
      // A wage request has no certification day to take.
      { caseId: live2, userId: u, caseNumber: "P-100-26100-444444", liveStatus: "IN PROCESS", wantsCertificationDay: false, wantsFiledDay: true },
    ]);
  });

  it("keeps watching when an account has two profile rows, instead of failing the read for everyone", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    await makeProfile(t, u);
    await makeProfile(t, u);
    const c = await makeCase(t, u, { caseNumber: "G-100-26100-111111" });
    const res = await t.query(internal.appCaseWatch.watchableCases, {});
    expect(res.rows.map((r) => r.caseId)).toEqual([c]);
  });

  it("tells the owner, once a day, when the watch stops at its cap and leaves cases out", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const { APP_WATCH_CAP } = await import("../appCaseWatch");
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let i = 0; i <= APP_WATCH_CAP; i++) {
        await ctx.db.insert("cases", {
          userId: u,
          employerName: "ACME Robotics",
          positionTitle: "Software Engineer",
          beneficiaryIdentifier: "A. Nguyen",
          caseNumber: `G-100-26100-${String(100000 + i)}`,
          caseStatus: "recruitment",
          progressStatus: "working",
          rfiEntries: [],
          rfeEntries: [],
          notes: [],
          isProfessionalOccupation: false,
          isFavorite: false,
          priorityLevel: "normal",
          tags: [],
          calendarSyncEnabled: true,
          documents: [],
          recruitmentApplicantsCount: 0,
          additionalRecruitmentMethods: [],
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    const recorded = () =>
      t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("systemErrors")),
      );
    expect((await sweep(t)).capped).toBe(true);
    expect(await recorded()).toHaveLength(1);
    await sweep(t);
    expect(await recorded(), "a second run the same day stays quiet").toHaveLength(1);
  }, 120_000);
});
