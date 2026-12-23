/**
 * The ETA 9089's certification day, filled from DOL's quarterly file for a saved case DOL calls CERTIFIED
 * (convex/certificationFromDol.ts). A deadline rule: the I-140's last day counts from this day, so a day that's late
 * or wrong moves someone's deadline.
 *
 * The database is stubbed through `global.fetch`, as appCaseWatch.test.ts does: `STATUS` is the live status table,
 * `FILE` is DOL's quarterly file (`perm_cases`), and `EVENTS` is the log of the days our sweep saw a move, which the
 * fill must never read. Every statement asked is kept in `ASKED`.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext, createAuthenticatedContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { calculateI140FilingDeadline } from "../lib/perm";

const originalFetch = global.fetch;

let STATUS: Map<string, string> = new Map();
let FILE: Map<string, { status: string; decisionDate: string }> = new Map();
let EVENTS: Map<string, number> = new Map();
let ASKED: string[] = [];

type Cell = string | number | null;

function cellOf(v: Cell) {
  if (v === null) return { type: "null" };
  if (typeof v === "number") return { type: "integer", value: String(v) };
  return { type: "text", value: v };
}

function result(cols: string[], rows: Cell[][]) {
  return {
    type: "ok",
    response: {
      type: "execute",
      result: { cols: cols.map((name) => ({ name })), rows: rows.map((r) => r.map(cellOf)) },
    },
  };
}

/** Answers each statement the way the database would, from the three tables above. */
function answer(sql: string, args: string[]) {
  const flat = sql.replace(/\s+/g, " ");
  ASKED.push(flat);
  const wanted = (n: string) => args.length === 0 || args.includes(n);
  if (/FROM perm_case_status\b/.test(flat)) {
    return result(
      ["case_number", "current_status", "is_final"],
      [...STATUS].filter(([n]) => wanted(n)).map(([n, s]) => [n, s, s === "CERTIFIED" ? 1 : 0]),
    );
  }
  if (/FROM perm_cases\b/.test(flat)) {
    const certifiedOnly = /status = 'certified'/.test(flat);
    return result(
      ["case_number", "decision_date"],
      [...FILE]
        .filter(([n, r]) => wanted(n) && (!certifiedOnly || r.status === "certified"))
        .map(([n, r]) => [n, r.decisionDate]),
    );
  }
  if (/FROM perm_case_events\b/.test(flat)) {
    return result(["at"], [...EVENTS].filter(([n]) => wanted(n)).map(([, at]) => [at]));
  }
  return result(["case_number"], []);
}

function installFetch() {
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (String(url).includes("/v2/pipeline")) {
      const body = JSON.parse(init?.body ?? "{}") as {
        requests: { type: string; stmt?: { sql: string; args?: { value?: string }[] } }[];
      };
      const results = body.requests.map((req) =>
        req.type === "execute" && req.stmt
          ? answer(req.stmt.sql, (req.stmt.args ?? []).map((a) => String(a.value ?? "")))
          : { type: "ok", response: { type: "close" } },
      );
      return { ok: true, status: 200, json: async () => ({ results }) } as unknown as Response;
    }
    return { ok: true, status: 200, json: async () => ({ id: "test-email" }), text: async () => "{}" } as unknown as Response;
  }) as typeof fetch;
}

beforeEach(() => {
  STATUS = new Map();
  FILE = new Map();
  EVENTS = new Map();
  ASKED = [];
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

const NUMBER = "G-100-25200-123456";
/** DOL's own certification day, as its quarterly file prints it. */
const DOL_DAY = "2026-09-24";
/** The day our sweep saw the case become CERTIFIED: a day after DOL's, as for one case in five in September 2026. */
const SEEN_AT = Date.parse("2026-09-25T14:00:00Z");

async function makeUser(t: T) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", { name: "Attorney", email: `u-${Math.random().toString(36).slice(2)}@example.com` }),
  );
}

/** A saved PERM case DOL's live status calls CERTIFIED, with no certification day: the case this fill is for. */
async function makeCertifiedCase(t: T, userId: Id<"users">, overrides: Record<string, unknown> = {}): Promise<Id<"cases">> {
  const now = Date.now();
  return await t.run(async (ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "ACME Robotics",
      positionTitle: "Software Engineer",
      caseNumber: NUMBER,
      caseStatus: "eta9089",
      progressStatus: "filed",
      eta9089FilingDate: "2025-07-19",
      liveStatus: "CERTIFIED",
      liveStatusSeenAt: SEEN_AT,
      liveStatusChangedAt: SEEN_AT,
      liveStatusIsFinal: true,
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

const getCase = (t: T, id: Id<"cases">) => t.run(async (ctx) => ctx.db.get(id));
const sweep = (t: T) => t.action(internal.appCaseWatch.sweepAppCaseStatuses, {});
const backfill = (t: T) => t.action(internal.certificationFromDol.backfillCertificationDays, {});

describe("a certified case takes its certification day from DOL's quarterly file", () => {
  it("fills the file's decision day, never the day the sweep saw the move, with its expiration and DOL's mark", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCertifiedCase(t, u);
    STATUS.set(NUMBER, "CERTIFIED");
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });
    EVENTS.set(NUMBER, SEEN_AT);

    const res = await sweep(t);
    expect(res.certificationDays).toBe(1);

    const doc = await getCase(t, c);
    expect(doc?.eta9089CertificationDate).toBe(DOL_DAY);
    expect(doc?.eta9089CertificationDate).not.toBe("2026-09-25");
    // The I-140's last day, from the calculator the app uses (certification + 179).
    expect(doc?.eta9089ExpirationDate).toBe(calculateI140FilingDeadline(DOL_DAY));
    expect(doc?.eta9089CertificationFrom).toBe("dol");
    // The stage follows the dates, as on any save.
    expect(doc?.caseStatus).toBe("i140");
    expect(ASKED.some((sql) => /perm_case_events/.test(sql))).toBe(false);
  });

  it("leaves a day the person typed as it is when DOL's file says another, keeps DOL's beside it and says so once", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCertifiedCase(t, u, { eta9089CertificationDate: "2026-09-20" });
    STATUS.set(NUMBER, "CERTIFIED");
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });

    await sweep(t);
    expect(await backfill(t)).toMatchObject({ asked: 1, filled: 0 });
    const doc = await getCase(t, c);
    expect(doc?.eta9089CertificationDate).toBe("2026-09-20");
    expect(doc?.eta9089CertificationFrom).toBeUndefined();
    expect(doc?.dolCertificationDate).toBe(DOL_DAY);
    const notices = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.caseId === c));
    expect(notices).toHaveLength(1);
    expect(notices[0]?.message).toContain("September 24, 2026");
    expect(notices[0]?.message).toContain("September 20, 2026");
  });

  it("asks nothing when the saved day is DOL's own, or once the I-140 is filed", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const same = await makeCertifiedCase(t, u, { eta9089CertificationDate: DOL_DAY });
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });
    await backfill(t);
    expect((await getCase(t, same))?.dolCertificationDate).toBeUndefined();

    const filed = await makeCertifiedCase(t, u, { eta9089CertificationDate: "2026-09-20", i140FilingDate: "2026-10-05" });
    await backfill(t);
    expect((await getCase(t, filed))?.dolCertificationDate).toBeUndefined();
    expect(await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).length)).toBe(0);
  });

  it("moves a worked-out expiration with its day on every save, keeps one entered by hand, and clears it with the day", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t);
    const c = await makeCertifiedCase(t, auth.userId, {
      eta9089CertificationDate: "2026-09-28",
      eta9089ExpirationDate: calculateI140FilingDeadline("2026-09-28"),
    });
    const save = async (dates: Record<string, string | null>) => {
      await auth.mutation(api.cases.update, { id: c, ...dates });
      return (await getCase(t, c))?.eta9089ExpirationDate;
    };
    expect(await save({ eta9089CertificationDate: "2026-09-21" })).toBe(calculateI140FilingDeadline("2026-09-21"));
    // The edit form sends every date it holds, the old expiration among them.
    const held = calculateI140FilingDeadline("2026-09-21");
    expect(await save({ eta9089CertificationDate: "2026-09-22", eta9089ExpirationDate: held })).toBe(calculateI140FilingDeadline("2026-09-22"));
    expect(await save({ eta9089ExpirationDate: "2027-03-01" })).toBe("2027-03-01");
    expect(await save({ eta9089CertificationDate: "2026-09-23" })).toBe("2027-03-01");
    expect(await save({ eta9089ExpirationDate: null })).toBe(calculateI140FilingDeadline("2026-09-23"));
    expect(await save({ eta9089CertificationDate: null })).toBeUndefined();
  });

  it("takes DOL's day when the owner picks it, moving the I-140's last day, and never asks again after 'keep mine'", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t);
    // Every saved certified case holds the expiration worked out from its day.
    const c = await makeCertifiedCase(t, auth.userId, {
      eta9089CertificationDate: "2026-09-28",
      eta9089ExpirationDate: calculateI140FilingDeadline("2026-09-28"),
    });
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });
    await backfill(t);

    const other = await createAuthenticatedContext(t, "Someone else");
    await expect(other.mutation(api.certificationFromDol.settleCertificationDay, { id: c, use: "dol" })).rejects.toThrow();
    expect((await getCase(t, c))?.eta9089CertificationDate).toBe("2026-09-28");

    expect(await auth.mutation(api.certificationFromDol.settleCertificationDay, { id: c, use: "dol" })).toBe("filled");
    const taken = await getCase(t, c);
    expect(taken).toMatchObject({ eta9089CertificationDate: DOL_DAY, eta9089CertificationFrom: "dol", eta9089ExpirationDate: calculateI140FilingDeadline(DOL_DAY) });
    expect(taken?.dolCertificationDate).toBeUndefined();

    // Changed back by hand, the difference is told again; kept, it's settled for good.
    await auth.mutation(api.cases.update, { id: c, eta9089CertificationDate: "2026-09-28" });
    await backfill(t);
    expect((await getCase(t, c))?.dolCertificationDate).toBe(DOL_DAY);
    expect(await auth.mutation(api.certificationFromDol.settleCertificationDay, { id: c, use: "own" })).toBe("kept");
    expect(await backfill(t)).toMatchObject({ asked: 0 });
    expect(await getCase(t, c)).toMatchObject({ eta9089CertificationDate: "2026-09-28", eta9089CertificationFrom: "own" });
    expect((await getCase(t, c))?.dolCertificationDate).toBeUndefined();
  });

  it("never uses the seen day: a case DOL's file doesn't hold yet stays empty", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCertifiedCase(t, u);
    STATUS.set(NUMBER, "CERTIFIED");
    // Certified after the file's last quarter: the event log knows when we saw it, the file has nothing.
    EVENTS.set(NUMBER, SEEN_AT);

    expect((await sweep(t)).certificationDays).toBe(0);
    expect(await backfill(t)).toMatchObject({ asked: 1, inFile: 0, filled: 0 });
    expect(await t.action(internal.certificationFromDol.fillCaseFromDol, { caseId: c })).toBe("not-in-file");

    const doc = await getCase(t, c);
    expect(doc?.eta9089CertificationDate).toBeUndefined();
    expect(doc?.eta9089ExpirationDate).toBeUndefined();
    expect(ASKED.some((sql) => /perm_cases\b/.test(sql))).toBe(true);
    expect(ASKED.some((sql) => /perm_case_events/.test(sql))).toBe(false);
  });

  it("reads only a certified row: a denial or withdrawal in the file gives no certification day", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCertifiedCase(t, u);
    STATUS.set(NUMBER, "CERTIFIED");
    FILE.set(NUMBER, { status: "withdrawn", decisionDate: DOL_DAY });

    expect(await backfill(t)).toMatchObject({ asked: 1, inFile: 0, filled: 0 });
    expect((await getCase(t, c))?.eta9089CertificationDate).toBeUndefined();
  });

  it("never fills the sample case", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const c = await makeCertifiedCase(t, u, { isSample: true });
    STATUS.set(NUMBER, "CERTIFIED");
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });

    await sweep(t);
    expect(await backfill(t)).toMatchObject({ asked: 0, filled: 0 });
    expect(
      await t.mutation(internal.certificationFromDol.fillCertificationDay, { caseId: c, caseNumber: NUMBER, day: DOL_DAY }),
    ).toBe("kept");
    expect((await getCase(t, c))?.eta9089CertificationDate).toBeUndefined();
  });

  it("refuses a day that contradicts the person's own dates, and leaves the case as it was", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    // The person's ETA 9089 filing day comes after DOL's certification day: a filing can't follow its own decision.
    const c = await makeCertifiedCase(t, u, { eta9089FilingDate: "2026-10-01" });
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });

    expect(
      await t.mutation(internal.certificationFromDol.fillCertificationDay, { caseId: c, caseNumber: NUMBER, day: DOL_DAY }),
    ).toBe("refused");
    const doc = await getCase(t, c);
    expect(doc?.eta9089CertificationDate).toBeUndefined();
    expect(doc?.eta9089CertificationFrom).toBeUndefined();
  });
});

describe("the one-time pass over the saved cases", () => {
  it("is idempotent: a second run writes nothing", async () => {
    const t = createTestContext();
    const u = await makeUser(t);
    const inFile = await makeCertifiedCase(t, u);
    const notYet = await makeCertifiedCase(t, u, { caseNumber: "G-100-26150-654321" });
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });

    expect(await backfill(t)).toMatchObject({ asked: 2, inFile: 1, filled: 1, capped: false });
    const first = await getCase(t, inFile);
    expect(first?.eta9089CertificationDate).toBe(DOL_DAY);

    expect(await backfill(t)).toMatchObject({ asked: 1, inFile: 0, filled: 0 });
    const second = await getCase(t, inFile);
    expect(second?.updatedAt).toBe(first?.updatedAt);
    expect(second?.eta9089CertificationDate).toBe(DOL_DAY);
    expect((await getCase(t, notYet))?.eta9089CertificationDate).toBeUndefined();
    const audits = await t.run(async (ctx) =>
      (await ctx.db.query("auditLogs").collect()).filter((a) => a.documentId === inFile.toString()),
    );
    expect(audits).toHaveLength(1);
  });
});

describe("DOL's mark on a filled day", () => {
  it("stays when a save sends the same day back, and goes when the person changes the day", async () => {
    const t = createTestContext();
    const auth = await createAuthenticatedContext(t);
    const c = await makeCertifiedCase(t, auth.userId);
    FILE.set(NUMBER, { status: "certified", decisionDate: DOL_DAY });
    await backfill(t);
    expect((await getCase(t, c))?.eta9089CertificationFrom).toBe("dol");

    await auth.mutation(api.cases.update, { id: c, eta9089CertificationDate: DOL_DAY });
    expect((await getCase(t, c))?.eta9089CertificationFrom).toBe("dol");

    await auth.mutation(api.cases.update, { id: c, eta9089CertificationDate: "2026-09-23" });
    const doc = await getCase(t, c);
    expect(doc?.eta9089CertificationDate).toBe("2026-09-23");
    expect(doc?.eta9089CertificationFrom).toBeUndefined();
  });
});
