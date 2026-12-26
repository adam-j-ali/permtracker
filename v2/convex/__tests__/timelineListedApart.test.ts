import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";

/**
 * What one person's timeline adds to the board, read before and after. A timeline waits off both lists while
 * the month its row would give is still running; one the list doesn't show moves no count on its own.
 */
type Row = Partial<Doc<"communityTimelines">>;
type T = ReturnType<typeof createTestContext>;
const at = (day: string) => vi.setSystemTime(new Date(`${day}T17:00:00Z`));
let made = 0;
const add = (t: T, row: Row) =>
  t.run((ctx) => {
    made += 1;
    return ctx.db.insert("communityTimelines", {
      editKeyHash: `key${made}`, ipHash: `ip${made}`, public: true, status: "approved", route: "adjustment", category: "eb2", country: "india",
      fieldOffice: "SFV", createdAt: Date.now(), updatedAt: Date.now(), ...row,
    } as never);
  });
const crowd = async (t: T, n: number, row: Row = {}) => {
  for (let i = 0; i < n; i++) await add(t, { i140FiledOn: "2025-02-10", i485FiledOn: "2026-02-10", ...row });
};
const months = (x: unknown) => [...new Set(JSON.stringify(x).match(/20\d\d-\d\d(?!-)/g) ?? [])];
const read = async (t: T) => ({ board: await t.query(api.communityTimelines.board, {}), office: await t.query(api.communityTimelines.office, { office: "SFV" }) });

/** The share form's save, and the same key's edit. Counted at once, as on the site. */
const save = async (t: T, n: number, input: Record<string, unknown>, caseNumber?: string) =>
  expect(
    await t.mutation(internal.communityTimelines.save, {
      editKeyHash: n.toString(16).padStart(64, "0"), ipHash: (n + 4096).toString(16).padStart(64, "0"), caseNumber,
      input: { public: true, category: "eb2", country: "china", route: "adjustment", fieldOffice: "SFV", ...input },
    }),
  ).toMatchObject({ ok: true, status: "approved" });
const china = (r: Awaited<ReturnType<typeof read>>) => [r.board.rows, r.office.rows].map((rows) => rows.filter((x) => x.country === "china"));

const originalFetch = global.fetch;
beforeEach(() => {
  vi.stubEnv("TIMELINE_AUTO_COUNT", "on");
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  global.fetch = originalFetch;
});

describe("a timeline shared in its own I-485's month", () => {
  it("is on neither list until the month is over, then on both with one month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    const start = await read(t);
    at("2026-12-10");
    await add(t, { permFiledOn: "2025-04-15", i485FiledOn: "2026-12-08", country: "china" });
    const mine = (r: Awaited<ReturnType<typeof read>>) => [...r.board.rows, ...r.office.rows].filter((x) => x.country === "china");
    for (const day of ["2026-12-10", "2026-12-20", "2026-12-30"]) {
      at(day);
      const now = await read(t);
      expect(mine(now)).toEqual([]);
      expect([now.board.shared, now.board.rows.length, now.office.shared, now.office.rows.length]).toEqual([26, 25, 26, 25]);
      expect(now.board.rows).toEqual(start.board.rows);
    }
    at("2026-12-31");
    expect(mine(await read(t))).toHaveLength(2);
    expect(months(mine(await read(t)))).toEqual(["2026-12"]);
  });

  it("stays on its lists, reading as before, when the I-485 is added to one shared in an earlier month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    await save(t, 1, { i140FiledOn: "2025-04-15" });
    const before = await read(t);
    at("2026-12-10");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-08" });
    const after = await read(t);
    expect([after.board.rows, after.office.rows]).toEqual([before.board.rows, before.office.rows]);
  });

  it("keeps its row through the share form when this month's I-485 is added a week later, reading as before until the month is over", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    at("2026-12-03");
    await save(t, 1, { i140FiledOn: "2025-04-15" });
    const before = china(await read(t));
    expect(before.map((rows) => rows.length)).toEqual([1, 1]);
    at("2026-12-10");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-09" });
    expect(china(await read(t))).toEqual(before);
    at("2026-12-20");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-08" });
    expect(china(await read(t))).toEqual(before);
    at("2026-12-31");
    expect(months(china(await read(t)))).toEqual(["2026-12"]);
    const kept = { board: await read(t), mine: await t.query(internal.communityTimelines.mine, { editKeyHash: "1".padStart(64, "0") }), out: await t.query(internal.communityTimelines.exportForMerge, {}) };
    expect(JSON.stringify(kept)).not.toContain("listedAt");
  });

  it("still waits when its date is corrected", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    at("2026-12-10");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-09" });
    expect(china(await read(t))).toEqual([[], []]);
    at("2026-12-12");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-08" });
    expect(china(await read(t))).toEqual([[], []]);
    at("2026-12-31");
    expect(china(await read(t)).map((rows) => rows.length)).toEqual([1, 1]);
  });

  it("keeps its row when DOL's dates for its case arrive days later, and waits when they come with the save", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    at("2026-12-03");
    const perm = { permFiledOn: "2026-12-01", permCertifiedOn: null, source: null };
    const id = await add(t, { country: "china", caseNumber: "G-100-25001-000001" });
    await add(t, { country: "china", caseNumber: "G-100-25001-000002" });
    await t.mutation(internal.communityTimelines.setPermHalf, { caseNumber: "G-100-25001-000002", ...perm });
    const before = china(await read(t));
    expect(before.map((rows) => rows.length)).toEqual([1, 1]);
    at("2026-12-05");
    await t.mutation(internal.communityTimelines.setPermHalf, { caseNumber: "G-100-25001-000001", ...perm });
    expect(china(await read(t))).toEqual(before);
    expect((await t.run((ctx) => ctx.db.get(id)))?.listedAt).toBeDefined();
  });

  it("starts over once it leaves the lists: private for a while, it waits when it comes back with this month's date", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    at("2026-12-03");
    await save(t, 1, { i140FiledOn: "2025-04-15" });
    at("2026-12-05");
    await save(t, 1, { i140FiledOn: "2025-04-15", biometricsOn: "2025-06-15" });
    expect(china(await read(t)).map((rows) => rows.length)).toEqual([1, 1]);
    at("2026-12-07");
    await save(t, 1, { i140FiledOn: "2025-04-15", public: false });
    at("2026-12-10");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-09" });
    expect(china(await read(t))).toEqual([[], []]);
    at("2026-12-31");
    expect(china(await read(t)).map((rows) => rows.length)).toEqual([1, 1]);
  });

  it("waits when a case is added as it goes public and DOL's dates follow, however long ago it was shared", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    at("2026-12-03");
    const id = await add(t, { country: "china", public: false });
    at("2026-12-10");
    await t.run((ctx) => ctx.db.patch(id, { public: true, caseNumber: "G-100-25001-000003", updatedAt: Date.now() }));
    await t.mutation(internal.communityTimelines.setPermHalf, { caseNumber: "G-100-25001-000003", permFiledOn: "2026-12-08", permCertifiedOn: null, source: null });
    expect(china(await read(t))).toEqual([[], []]);
    expect((await t.run((ctx) => ctx.db.get(id)))?.listedAt).toBeUndefined();
  });

  it("waits when a private one from an earlier month goes public with this month's I-485", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-10");
    const t = createTestContext();
    await crowd(t, 25);
    await save(t, 1, { i140FiledOn: "2025-04-15", public: false });
    at("2026-12-10");
    await save(t, 1, { i140FiledOn: "2025-04-15", i485FiledOn: "2026-12-08" });
    expect(china(await read(t))).toEqual([[], []]);
    at("2026-12-31");
    expect(china(await read(t)).map((rows) => rows.length)).toEqual([1, 1]);
  });

  it("doesn't open a list on timelines that wait", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-10");
    const t = createTestContext();
    await crowd(t, 3, { i485FiledOn: "2026-12-08" });
    expect((await read(t)).office).toMatchObject({ shared: 3, open: false, rows: [] });
  });
});

describe("the board's counts", () => {
  it("move by fives for timelines the list doesn't show, and one by one for its rows as they read", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-20");
    const t = createTestContext();
    const told: Row = {
      rfeForm: "i485", rfeReason: "medical", contacts: [{ on: "2026-05-01", kind: "emma" }],
      accountEvents: ["2026-04-01", "2026-05-01", "2026-06-01"].map((on) => ({ on, form: "i485" as const, code: "FTA0" })),
    };
    await crowd(t, 30, told);
    const counts = async () => {
      const { board: b, office: o } = await read(t);
      return { waiting: b.waiting, rfe: b.rfe, codes: b.codes, contacts: b.contacts, thirdFta0: b.thirdFta0, office: o.codes };
    };
    const first = await counts();
    await crowd(t, 4, { ...told, public: false });
    expect(await counts()).toEqual(first);
    await crowd(t, 1, { ...told, public: false });
    const five = await counts();
    const n = (c: typeof first) => [
      c.waiting.byStage.find((s) => s.id === "i485")!.count, c.waiting.lines[0]!.total, c.rfe.total, c.codes[0]!.timelines,
      c.contacts.find((x) => x.kind === "emma")!.reported, c.thirdFta0.reported, c.office[0]!.timelines,
    ];
    expect(n(first)).toEqual(Array(7).fill(30));
    expect(n(five)).toEqual(Array(7).fill(35));

    // A green card its row still holds back moves nothing; once the row says it, the counts do.
    await crowd(t, 1, { ...told, i485FiledOn: "2026-02-10", greenCardOn: "2026-11-15" });
    expect((await counts()).waiting.byStage.find((s) => s.id === "done")!.count).toBe(0);
    at("2026-12-10");
    expect((await counts()).waiting.byStage.find((s) => s.id === "done")!.count).toBe(1);
  });

  it("read their medians from the listed timelines alone, so no private one moves them, shared or edited", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-11-20");
    const t = createTestContext();
    const told = (day: number, card?: string): Row => ({
      i485FiledOn: "2026-01-10", greenCardOn: card, contacts: [{ on: `2026-05-${10 + day}`, kind: "emma" }],
      accountEvents: ["2026-02-01", "2026-03-01", `2026-05-${10 + day}`].map((on) => ({ on, form: "i485" as const, code: "FTA0" })),
    });
    const figures = async () => {
      const { board: b } = await read(t);
      const emma = b.contacts.find((x) => x.kind === "emma")!;
      return { medians: [b.thirdFta0.medianToCard, emma.medianToCard], counts: [b.thirdFta0.withCard, b.thirdFta0.waiting, emma.withCard, emma.waiting] };
    };
    for (let i = 0; i < 5; i++) {
      await add(t, told(i, "2026-06-10"));
      await add(t, told(i));
    }
    const first = await figures();
    expect(first).toEqual({ medians: [29, 29], counts: [5, 5, 5, 5] });
    // Days far from the listed ones, so any one of them taken in would move a median.
    const far = await Promise.all(Array.from({ length: 5 }, () => add(t, { ...told(19), public: false })));
    expect(await figures()).toEqual({ medians: first.medians, counts: [5, 10, 5, 10] });
    await t.run((ctx) => ctx.db.patch(far[0]!, { greenCardOn: "2026-11-10" }));
    expect((await figures()).medians).toEqual(first.medians);
  });
});

describe("a request for evidence on a listed row", () => {
  it("says its days only once the page prints the sentence naming them, and never what it asked for", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-10");
    const t = createTestContext();
    await crowd(t, 25);
    await add(t, { i485FiledOn: "2026-02-10", country: "china", rfeForm: "i485", rfeReason: "medical", rfeIssuedOn: "2026-05-11", rfeRespondedOn: "2026-06-10" });
    const days = async () => china(await read(t)).map((rows) => rows.map((x) => (x.rfe as { issuedDay: number | null } | null)?.issuedDay));
    expect(await days()).toEqual([[null], [null]]);
    vi.stubEnv("RFE_DAYS_ROWS_OPEN", "on");
    expect(await days()).toEqual([[90], [90]]);
    expect(JSON.stringify(await read(t))).not.toContain("medical");
  });
});
