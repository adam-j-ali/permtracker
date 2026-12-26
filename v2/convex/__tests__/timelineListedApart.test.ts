import { afterEach, describe, expect, it, vi } from "vitest";

import { trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";

/**
 * What one person's timeline adds to the board, read before and after. A timeline shared in the month its row would
 * give waits off both lists until that month is over; one the list doesn't show moves no count on its own.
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

afterEach(() => {
  vi.useRealTimers();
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
    const id = await add(t, { permFiledOn: "2025-04-15", country: "china" });
    const before = await read(t);
    at("2026-12-10");
    await t.run((ctx) => ctx.db.patch(id, { i485FiledOn: "2026-12-08" }));
    const after = await read(t);
    expect([after.board.rows, after.office.rows]).toEqual([before.board.rows, before.office.rows]);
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
});
