import { describe, expect, it } from "vitest";

import { figuresForCase, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { cohortOfKind } from "@/lib/myReceipts";
import { filedWithOf, oddsOfKind, sampleOfKind } from "@/lib/i485FiledWith";
import { mixesKinds } from "@/lib/i485Kinds";
import { estimateMonthsAhead, kindSoFar, outlookSet, outlookView } from "@/lib/monthAhead";
import type { OpenOddsDoc } from "@/lib/openOdds";
import { monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

const NEWEST = monthIndex("2026-11");
const MONTHS = 30;
const month = (age: number) => monthFromIndex(NEWEST - age);
const ages = Array.from({ length: MONTHS }, (_, age) => age);

/** One kind whose cases still open are decided at `leaves` a month; `slow` months stand somewhere else entirely. */
const openAt = (leaves: number) => (age: number) => (1 - leaves) ** age;

function docs(): { odds: OpenOddsDoc; sample: SampleMonthsDoc } {
  const rows = (leaves: number) =>
    ages.map((i) => [month(i), 100_000, Math.round(100_000 * (1 - (1 - leaves) ** (28 / 30.44))), 0] as [string, number, number, number]).reverse();
  const months = (share: (age: number) => number) =>
    Object.fromEntries(ages.map((age) => [month(age), [1000, Math.round(1000 * share(age)), 1000 - Math.round(1000 * share(age))] as const]));
  const group = (share: number) => ({ count: Math.round(1000 * share), share, low: share, high: share, estimated: 1000 * share });
  const by_month = Object.fromEntries(ages.map((age) => [month(age), { "I-485": { counted: 1000, drawn_cases: 1000, groups: { waiting: group(openAt(0.1)(age)), approved: group(1 - openAt(0.1)(age)) } } }]));
  return {
    odds: { from: "2026-12-01", to: "2026-12-28", forms: { "I-485": rows(0.1) }, kinds: { "I-485": { i130: rows(0.2), i140: rows(0.01), alone: rows(0.1) } } },
    // The I-140 months stand nowhere near its pace, so its sum doesn't hold.
    sample: { as_of: "2026-12-28", groups: [], by_month, kinds: { "I-485": { i130: months(openAt(0.2)), i140: months(openAt(0.1)), alone: months(openAt(0.1)) } } } as unknown as SampleMonthsDoc,
  };
}

describe("a case's own kind of I-485", () => {
  const i485 = { i485FilingDate: "2025-04-02" };
  it("is the petition filed the same day", () => {
    expect(filedWithOf({ ...i485, i130FilingDate: "2025-04-02", caseBasis: "family" })).toBe("i130");
    expect(filedWithOf({ ...i485, i140FilingDate: "2025-04-02" })).toBe("i140");
    expect(filedWithOf({ i485ReceiptDate: "2025-04-02", i140ReceiptDate: "2025-04-02" })).toBe("i140");
  });
  it("is on its own when the petition went in another day", () => {
    expect(filedWithOf({ ...i485, i140FilingDate: "2024-01-05" })).toBe("alone");
    expect(filedWithOf({ ...i485, i130FilingDate: "2024-01-05", caseBasis: "family" })).toBe("alone");
  });
  it("isn't told from a filing day beside a receipt day, or two notices of one package", () => {
    expect(filedWithOf({ ...i485, i130ReceiptDate: "2025-04-07", caseBasis: "family" })).toBeNull();
    expect(filedWithOf({ i485ReceiptDate: "2025-04-02", i140ReceiptDate: "2025-04-04" })).toBeNull();
    // Both filing days are known, so the receipt days don't count.
    expect(filedWithOf({ ...i485, i485ReceiptDate: "2025-04-09", i130FilingDate: "2025-04-02", i130ReceiptDate: "2025-04-05", caseBasis: "family" })).toBe("i130");
    // A second petition of the other kind, long before, doesn't change what went with it.
    expect(filedWithOf({ ...i485, i140FilingDate: "2025-04-02", i130FilingDate: "2020-01-05" })).toBe("i140");
  });
  it("is never guessed", () => {
    expect(filedWithOf(i485)).toBeNull();
    expect(filedWithOf({ i130FilingDate: "2025-04-02" })).toBeNull();
    expect(filedWithOf({ ...i485, i130FilingDate: "2024-01-05" })).toBeNull();
  });
});

describe("one kind's figures", () => {
  const { odds, sample } = docs();

  it("reads as the pooled documents do", () => {
    const narrowed = sampleOfKind(sample, "i130")!;
    const row = monthProgress(narrowed, "I-485").find((r) => r.month === month(3))!;
    expect(row.counted).toBe(1000);
    expect(row.open).toBeCloseTo(0.8 ** 3, 2);
    expect(row.approved + row.open + row.closed).toBeCloseTo(1, 6);
    expect(oddsOfKind(odds, "i130")!.forms["I-485"]).toBe(odds.kinds!["I-485"]!.i130);
  });

  it("works each kind out by its own months and pace, and shows nothing where its sum misses", () => {
    const set = outlookSet(odds, sample, "I-485");
    expect(set.all!.filedWith).toBeUndefined();
    const family = set.byKind!.i130!;
    const at = (o: typeof family) => o.months.find((m) => m.month === month(2))!.by[0]!;
    expect(at(family)).toBeGreaterThan(at(set.all!));
    expect(set.byKind!.i140).toBeNull();
    expect(outlookView(family, month(2))!.headline).toContain("of those filed with an I-130");
    expect(outlookView(set.all!, month(2))!.headline).not.toContain("filed with");
  });

  it("says how many are decided so far where a kind has no answer ahead", () => {
    const set = outlookSet(odds, sample, "I-485");
    expect(set.byKind!.i140).toBeNull();
    const row = monthProgress(sampleOfKind(sample, "i140")!, "I-485").find((r) => r.month === month(3))!;
    const said = kindSoFar(set, "i140", month(3))!;
    expect(said.line).toContain(`${Math.round(100 * (1 - row.open))} of 100 I-485s filed with an I-140 in`);
    expect(said.rest).not.toBeNull();
    expect(kindSoFar(set, "i140", "1999-01")).toBeNull();
    expect(set.soFar!.i130[month(2)]).toBeUndefined();
  });

  it("says nothing by kind until a load has told the kinds apart, and nothing by kind on another form", () => {
    const before = { odds: { ...odds, kinds: undefined }, sample: { ...sample, kinds: undefined } };
    expect(outlookSet(before.odds, before.sample, "I-485").byKind).toBeNull();
    expect(estimateMonthsAhead(before.odds, before.sample, "I-485", "i130")).toEqual(estimateMonthsAhead(before.odds, before.sample, "I-485"));
    expect(outlookSet(odds, sample, "I-765").byKind).toBeNull();
    expect(sampleOfKind(before.sample, "i130")).toBeNull();
  });

  it("is what a saved case is read beside, and a case that doesn't say keeps the pooled ones", () => {
    const own = { measured: { asOf: "2026-12-28", months: [] }, ahead: null };
    const figures = { steps: { i485: { official: null, measured: null, community: null } }, ahead: {}, i485ByKind: { i130: own } } as unknown as StepFiguresPayload;
    expect(figuresForCase(figures, { i485FilingDate: "2025-04-02", i130FilingDate: "2025-04-02" }).steps.i485.measured!.filedWith).toBe("i130");
    expect(figuresForCase(figures, { i485FilingDate: "2025-04-02" })).toBe(figures);
    const cohort = { month: "2025-04", decided: 0.55, counted: 900, full: false, byKind: { i130: { decided: 0.83, counted: 400 } } };
    expect(cohortOfKind(cohort, "i130")).toMatchObject({ decided: 0.83, counted: 400, filedWith: "i130" });
    expect(cohortOfKind(cohort, "i140")).toBe(cohort);
    expect(cohortOfKind(cohort, null)).toBe(cohort);
  });

  it("leaves the refugee and asylum caution off the two kinds that hold none", () => {
    expect([mixesKinds("I-485", "2025-04"), mixesKinds("I-485", "2025-04", "alone"), mixesKinds("I-485", "2025-04", "i130"), mixesKinds("I-485", "2025-04", "i140")]).toEqual([true, true, false, false]);
  });
});
