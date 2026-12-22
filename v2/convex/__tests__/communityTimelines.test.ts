import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext, fillRateWindow } from "../../test-utils/convex";
import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { GLOBAL_BUDGET, PER_IP } from "../communityTimelines";

/**
 * Community timelines: the save path's refusals and limits, that a person can
 * read, edit and remove only their own row, that the PERM half comes from
 * DOL's record and never from the body, and that the public board carries
 * nothing that identifies a case. The budget tests fill until the endpoint
 * says no and THROW if it never does, so an unexhausted limit cannot pass.
 */

const CASE = "G-100-25324-425560";
const KEY = "1".repeat(64);
const IP_A = "a".repeat(64);
const IP_B = "b".repeat(64);
const originalFetch = global.fetch;

function cellOf(v: string | number | null) {
  if (v === null) return { type: "null" };
  if (typeof v === "number") return { type: "integer", value: String(v) };
  return { type: "text", value: v };
}
function hrana(rows: Record<string, string | number | null>[]) {
  const cols = rows.length > 0 ? Object.keys(rows[0]!) : [];
  return {
    type: "ok",
    response: {
      type: "execute",
      result: { cols: cols.map((name) => ({ name })), rows: rows.map((r) => cols.map((c) => cellOf(r[c] ?? null))) },
    },
  };
}

/** DOL's record for CASE, as the mirror would answer. */
function fakeMirror(opts: { status?: string; published?: string | null; observedAt?: number | null } = {}) {
  global.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (!String(url).includes("/v2/pipeline")) return new Response("{}", { status: 200 });
    const body = JSON.parse(init?.body ?? "{}") as { requests: { type: string; stmt?: { sql: string } }[] };
    const results = body.requests.map((req) => {
      if (req.type !== "execute" || !req.stmt) return { type: "ok", response: { type: "close" } };
      const sql = req.stmt.sql;
      if (sql.includes("FROM perm_case_status")) {
        return hrana([{ filing_date: "2025-11-20", current_status: opts.status ?? "CERTIFIED" }]);
      }
      if (sql.includes("FROM perm_cases")) {
        return hrana(opts.published ? [{ received_date: "2025-11-20", decision_date: opts.published }] : []);
      }
      if (sql.includes("FROM perm_case_events")) return hrana([{ at: opts.observedAt ?? null }]);
      return hrana([]);
    });
    return new Response(JSON.stringify({ results }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "https://example.turso.io");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "stub-token");
  fakeMirror();
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
});

/** The owner's yes for every row, written straight to the table (the admin's own path is in communityTimelineReview.test.ts). */
async function approveAll(t: ReturnType<typeof createTestContext>) {
  await t.run(async (ctx) => {
    for (const r of await ctx.db.query("communityTimelines").take(1000)) await ctx.db.patch(r._id, { status: "approved" });
  });
}

/** One legacy milestone report, written straight to its closed table (nothing else writes it any more). */
async function legacyReport(
  t: ReturnType<typeof createTestContext>,
  kind: "i140-filed" | "i140-approved" | "i485-filed" | "i485-approved",
  eventDate: string,
  ipHash: string,
) {
  await t.run((ctx) => ctx.db.insert("caseMilestones", { caseNumber: CASE, kind, eventDate, submittedAt: Date.now(), ipHash }));
}

const save = (over: Record<string, unknown> = {}, who: { key?: string; ip?: string; caseNumber?: string } = {}) => ({
  caseNumber: who.caseNumber ?? CASE,
  editKeyHash: who.key ?? KEY,
  ipHash: who.ip ?? IP_A,
  input: { category: "eb3", route: "adjustment", i140FiledOn: "2026-05-01", ...over },
});

describe("communityTimelines.save", () => {
  it("records a timeline, and the owner reads it back by key; nobody else can", async () => {
    const t = trackedTestContext();
    const r = await t.mutation(internal.communityTimelines.save, save({ premium: true, public: true }));
    expect(r.ok).toBe(true);
    const mine = await t.query(internal.communityTimelines.mine, { caseNumber: CASE, editKeyHash: KEY });
    expect(mine?.input).toMatchObject({ category: "eb3", premium: true, public: true, i140FiledOn: "2026-05-01" });
    const stranger = await t.query(internal.communityTimelines.mine, { caseNumber: CASE, editKeyHash: "2".repeat(64) });
    expect(stranger).toBeNull();
  });

  it("an edit replaces every field, so a cleared date is really cleared", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ i140ApprovedOn: "2026-05-12" }));
    const again = await t.mutation(internal.communityTimelines.save, save({ i140ApprovedOn: null }));
    expect(again.message).toMatch(/updated/);
    const mine = await t.query(internal.communityTimelines.mine, { caseNumber: CASE, editKeyHash: KEY });
    expect(mine?.input.i140ApprovedOn).toBeUndefined();
    const rows = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(rows).toHaveLength(1);
  });

  it.each([
    ["a non-PERM number", save({}, { caseNumber: "P-100-26125-868956" })],
    ["a malformed key", save({}, { key: "short" })],
    ["no date after PERM", save({ i140FiledOn: null })],
    ["a choice outside the list", save({ category: "eb5" })],
  ])("refuses %s and writes nothing", async (_, args) => {
    const t = trackedTestContext();
    const r = await t.mutation(internal.communityTimelines.save, args as never);
    expect(r.ok).toBe(false);
    const rows = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(rows).toHaveLength(0);
  });

  it("ignores any PERM date in the body: the PERM half is DOL's to supply", async () => {
    const t = trackedTestContext();
    const args = save();
    (args.input as Record<string, unknown>).permCertifiedOn = "2020-01-01";
    // The validator rejects the unknown field outright, so nothing is written.
    await expect(t.mutation(internal.communityTimelines.save, args as never)).rejects.toThrow();
    const rows = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(rows).toHaveLength(0);
  });

  it("caps timelines per case per address BEFORE charging any limit", async () => {
    const t = trackedTestContext();
    for (let i = 0; i < 3; i++) {
      const r = await t.mutation(internal.communityTimelines.save, save({}, { key: String(i + 3).repeat(64) }));
      expect(r.ok).toBe(true);
    }
    const before = await t.run(async (ctx) => ctx.db.query("rateLimits").take(1000));
    const fourth = await t.mutation(internal.communityTimelines.save, save({}, { key: "9".repeat(64) }));
    expect(fourth).toMatchObject({ ok: false, throttled: true });
    const after = await t.run(async (ctx) => ctx.db.query("rateLimits").take(1000));
    expect(after.length).toBe(before.length);
  });

  it("the per-address hourly limit refuses", async () => {
    const t = trackedTestContext();
    let refused = false;
    for (let i = 0; i < PER_IP.limit + 5 && !refused; i++) {
      // Distinct cases so the per-case cap never fires first.
      const c = `G-100-25324-${String(425560 + i).padStart(6, "0")}`;
      const r = await t.mutation(internal.communityTimelines.save, save({}, { caseNumber: c }));
      if (!r.ok) {
        expect(r.throttled).toBe(true);
        refused = true;
      }
    }
    if (!refused) throw new Error(`${PER_IP.limit + 5} saves from one address were never refused`);
  });

  it("the global daily budget refuses new timelines across rotating addresses", async () => {
    const t = trackedTestContext();
    const LEFT = 3;
    await fillRateWindow(t, "all", "timeline-save-global", GLOBAL_BUDGET.limit - LEFT);
    let refusedAt = -1;
    for (let i = 0; i < LEFT + 20 && refusedAt < 0; i++) {
      const ip = i.toString(16).padStart(64, "0");
      const c = `G-100-25324-${String(100000 + i).padStart(6, "0")}`;
      // A key of its own each time: one key is one row, and only a NEW row draws on the day's budget.
      const r = await t.mutation(internal.communityTimelines.save, save({}, { caseNumber: c, ip, key: (i + 1).toString(16).padStart(64, "0") }));
      if (!r.ok) refusedAt = i;
    }
    if (refusedAt < 0) throw new Error(`${LEFT + 20} new timelines were never refused`);
    expect(refusedAt).toBe(LEFT);
  });
});

describe("communityTimelines.remove", () => {
  it("removes the owner's row and only the owner's", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save());
    await t.mutation(internal.communityTimelines.save, save({}, { key: "2".repeat(64), ip: IP_B }));
    const wrong = await t.mutation(internal.communityTimelines.remove, { caseNumber: CASE, editKeyHash: "3".repeat(64) });
    expect(wrong.ok).toBe(false);
    const right = await t.mutation(internal.communityTimelines.remove, { caseNumber: CASE, editKeyHash: KEY });
    expect(right.ok).toBe(true);
    const rows = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(rows.map((r) => r.editKeyHash)).toEqual(["2".repeat(64)]);
  });
});

describe("the PERM half", () => {
  it("takes the certification date from DOL's published file when it exists", async () => {
    fakeMirror({ published: "2026-04-02", observedAt: Date.UTC(2026, 8, 17) });
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save());
    await t.action(internal.communityTimelines.verifyCase, { caseNumber: CASE });
    const [row] = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(row).toMatchObject({ permFiledOn: "2025-11-20", permCertifiedOn: "2026-04-02", permCertifiedSource: "disclosure" });
  });

  it("falls back to the day the sweep saw it certified, only while DOL still says certified", async () => {
    fakeMirror({ published: null, observedAt: Date.UTC(2026, 8, 17, 14) });
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save());
    await t.action(internal.communityTimelines.verifyCase, { caseNumber: CASE });
    const [row] = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(row).toMatchObject({ permCertifiedOn: "2026-09-17", permCertifiedSource: "observed" });

    fakeMirror({ status: "ANALYST REVIEW", published: null, observedAt: Date.UTC(2026, 8, 17) });
    await t.action(internal.communityTimelines.verifyCase, { caseNumber: CASE });
    const [again] = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(again!.permCertifiedOn).toBeUndefined();
    expect(again!.permFiledOn).toBe("2025-11-20");
  });
});

describe("communityTimelines.board", () => {
  it("stays closed below the threshold and never returns a case number or a hash", async () => {
    fakeMirror({ published: "2026-04-02" });
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ public: true }));
    await t.action(internal.communityTimelines.verifyCase, { caseNumber: CASE });
    await approveAll(t);
    const b = await t.query(api.communityTimelines.board, {});
    expect(b).toMatchObject({ total: 1, shared: 1, open: false });
    expect(b.rows).toHaveLength(0);
    const text = JSON.stringify(b);
    expect(text).not.toContain(CASE);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain(IP_A);
  });

  it("opens at the threshold and lists only shared rows, still without a case number", async () => {
    const t = trackedTestContext();
    const n = 25;
    for (let i = 0; i < n + 3; i++) {
      const c = `G-100-25324-${String(200000 + i).padStart(6, "0")}`;
      await t.mutation(
        internal.communityTimelines.save,
        save({ public: i < n }, { caseNumber: c, ip: i.toString(16).padStart(64, "0"), key: (i + 1).toString(16).padStart(64, "0") }),
      );
    }
    await approveAll(t);
    const b = await t.query(api.communityTimelines.board, {});
    expect(b.open).toBe(true);
    expect(b.total).toBe(n + 3);
    expect(b.shared).toBe(n);
    expect(b.rows).toHaveLength(n);
    expect(JSON.stringify(b)).not.toMatch(/G-100-25324-2\d{5}/);
  });

  it("one person's several cases never open a list, an office's or the board's", async () => {
    const t = trackedTestContext();
    const share = (i: number, ip: string) =>
      t.mutation(
        internal.communityTimelines.save,
        save({ public: true, fieldOffice: "NYC" }, { caseNumber: `G-100-25324-${300000 + i}`, ip: ip.repeat(64), key: (i + 1).toString(16).padStart(64, "0") }),
      );
    // Three cases from one connection, then a second and a third person.
    for (let i = 0; i < 3; i++) await share(i, "a");
    await share(3, "b");
    await approveAll(t);
    expect(await t.query(api.communityTimelines.office, { office: "NYC" })).toMatchObject({ shared: 4, open: false, rows: [] });
    await share(4, "c");
    await approveAll(t);
    expect((await t.query(api.communityTimelines.office, { office: "NYC" })).open).toBe(true);
  });

  it("a hidden row leaves every count", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ public: true }));
    await approveAll(t);
    expect((await t.query(api.communityTimelines.board, {})).total).toBe(1);
    const [row] = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    await t.mutation(internal.communityTimelines.hide, { id: row!._id, hidden: true });
    const b = await t.query(api.communityTimelines.board, {});
    expect(b.total).toBe(0);
  });
});

describe("the case summary", () => {
  it("counts timelines and legacy milestone reports toward the same stops", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ i140ApprovedOn: "2026-05-12" }));
    await legacyReport(t, "i140-approved", "2026-05-15", IP_B);
    await legacyReport(t, "i485-filed", "2026-06-01", "c".repeat(64));
    await approveAll(t);
    const s = await t.query(internal.communityTimelines.caseSummary, { caseNumber: CASE });
    expect(s.withheld).toBe(false);
    expect(s.timelines).toBe(1);
    expect(s.stops.find((x) => x.id === "i140ApprovedOn")!.count).toBe(2);
    expect(s.stops.find((x) => x.id === "i140FiledOn")!.count).toBe(1);
  });

  // One case is one person's filing: until three people have added dates, the counts would be theirs.
  it("withholds every count until three people have added dates for the case", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ i140ApprovedOn: "2026-05-12" }));
    await legacyReport(t, "i140-approved", "2026-05-15", IP_B);
    // The same address twice is one person.
    await legacyReport(t, "i485-filed", "2026-06-01", IP_B);
    await approveAll(t);
    const s = await t.query(internal.communityTimelines.caseSummary, { caseNumber: CASE });
    expect(s.withheld).toBe(true);
    expect(s.timelines).toBe(0);
    expect(s.stops.every((x) => x.count === 0)).toBe(true);
  });

  // One connection adding timelines of its own can't lift the floor and read the one real person's dates.
  it("counts one address once, however many timelines it saved", async () => {
    const t = trackedTestContext();
    await t.mutation(internal.communityTimelines.save, save({ i140ApprovedOn: "2026-05-12" }));
    await t.mutation(internal.communityTimelines.save, save({}, { key: "b".repeat(64), ip: IP_B }));
    await t.mutation(internal.communityTimelines.save, save({}, { key: "d".repeat(64), ip: IP_B }));
    await approveAll(t);
    const s = await t.query(internal.communityTimelines.caseSummary, { caseNumber: CASE });
    expect(s.withheld).toBe(true);
    expect(s.stops.every((x) => x.count === 0)).toBe(true);
  });
});

describe("the HTTP layer", () => {
  it("hashes the key it is given, and refuses a missing key and an oversized body", async () => {
    const t = trackedTestContext();
    const post = (path: string, body: unknown) =>
      t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const bad = await post("/timeline/save", { caseNumber: CASE, i140FiledOn: "2026-05-01" });
    expect(bad.status).toBe(400);
    const ok = await post("/timeline/save", { caseNumber: CASE, key: "c".repeat(64), i140FiledOn: "2026-05-01", public: true });
    expect(ok.status).toBe(200);
    const [row] = await t.run(async (ctx) => ctx.db.query("communityTimelines").take(1000));
    expect(row!.editKeyHash).not.toBe("c".repeat(64));
    expect(row!.editKeyHash).toMatch(/^[0-9a-f]{64}$/);
    const mine = await post("/timeline/mine", { caseNumber: CASE, key: "c".repeat(64) });
    expect(((await mine.json()) as { mine: { input: { public: boolean } } }).mine.input.public).toBe(true);
    const huge = await post("/timeline/save", { caseNumber: CASE, key: "c".repeat(64), filler: "x".repeat(5000) });
    expect(huge.status).toBe(400);
  });
});

describe("permHalfFrom", () => {
  it("dates a certification the sweep saw by its Eastern day", async () => {
    const { permHalfFrom } = await import("../communityTimelines");
    // 9:30 PM Eastern on Nov 24 2026 is 02:30 UTC on Nov 25.
    const at = Date.UTC(2026, 10, 25, 2, 30);
    expect(permHalfFrom({ filing_date: "2025-12-01", current_status: "Certified" }, undefined, { at: String(at) })).toEqual({
      permFiledOn: "2025-12-01",
      permCertifiedOn: "2026-11-24",
      source: "observed",
    });
  });
  it("prefers the disclosure file's day, and leaves an undecided case open", async () => {
    const { permHalfFrom } = await import("../communityTimelines");
    expect(permHalfFrom(undefined, { received_date: "2025-01-02", decision_date: "2026-03-04" }, undefined)).toEqual({
      permFiledOn: "2025-01-02",
      permCertifiedOn: "2026-03-04",
      source: "disclosure",
    });
    expect(permHalfFrom({ filing_date: "2025-01-02", current_status: "Analyst review" }, undefined, { at: "1795617903127" })).toEqual({
      permFiledOn: "2025-01-02",
      permCertifiedOn: null,
      source: null,
    });
  });
});
