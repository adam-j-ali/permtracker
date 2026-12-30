import { describe, expect, it } from "vitest";

import { approvalPaceWords, officeFormFigures, officeFormHere, type OfficeFormQuarter } from "../officeFormCounts";

const q = (fy: number, quarter: number, counts: Partial<OfficeFormQuarter> = {}): OfficeFormQuarter => ({
  fy,
  quarter,
  quarterEnd: `${fy}-01-01`,
  sourceFile: `n400_fy${fy}_q${quarter}.xlsx`,
  received: 1000,
  approved: 800,
  denied: 50,
  pending: 4000,
  ...counts,
});

describe("officeFormHere", () => {
  it("takes the newest quarter and the one right before it", () => {
    const here = officeFormHere({ newest: { fy: 2026, quarter: 3 }, rows: [q(2026, 2), q(2026, 3)] });
    expect(here?.now.quarter).toBe(3);
    expect(here?.before?.quarter).toBe(2);
  });

  it("reads the quarter before a Q1 as the previous year's Q4", () => {
    const here = officeFormHere({ newest: { fy: 2026, quarter: 1 }, rows: [q(2025, 4), q(2026, 1)] });
    expect(here?.before).toMatchObject({ fy: 2025, quarter: 4 });
  });

  it("compares with nothing across a missing quarter", () => {
    const here = officeFormHere({ newest: { fy: 2026, quarter: 3 }, rows: [q(2026, 1), q(2026, 3)] });
    expect(here?.now.quarter).toBe(3);
    expect(here?.before).toBeNull();
  });

  it("gives no figures to an office the newest quarter doesn't list, nor before any quarter is held", () => {
    expect(officeFormHere({ newest: { fy: 2026, quarter: 3 }, rows: [q(2026, 2)] })).toBeNull();
    expect(officeFormHere({ newest: null, rows: [] })).toBeNull();
  });
});

describe("officeFormFigures", () => {
  it("sets each count against the quarter before, fewer pending and more approved being good", () => {
    const figs = officeFormFigures({
      now: q(2026, 3, { received: 1100, approved: 700, denied: 50, pending: 3600 }),
      before: q(2026, 2, { received: 1000, approved: 800, denied: 40, pending: 4000 }),
    });
    const by = Object.fromEntries(figs.map((f) => [f.key, f]));
    expect(figs.map((f) => f.key)).toEqual(["received", "approved", "denied", "pending"]);
    expect(by.received!.trend).toEqual({ text: "10% more than FY26 Q2, Jan to Mar 2026", dir: "up", tone: "info" });
    expect(by.approved!.trend).toEqual({ text: "13% fewer than FY26 Q2, Jan to Mar 2026", dir: "down", tone: "bad" });
    expect(by.denied!.trend).toEqual({ text: "25% more than FY26 Q2, Jan to Mar 2026", dir: "up", tone: "info" });
    expect(by.pending!.trend).toEqual({ text: "10% fewer than FY26 Q2, Jan to Mar 2026", dir: "down", tone: "good" });
  });

  it("keeps a withheld cell null and compares it with nothing, on either side", () => {
    const figs = officeFormFigures({ now: q(2026, 3, { denied: null }), before: q(2026, 2, { approved: null }) });
    const by = Object.fromEntries(figs.map((f) => [f.key, f]));
    expect(by.denied!.value).toBeNull();
    expect(by.denied!.trend).toBeUndefined();
    expect(by.approved!.value).toBe(800);
    expect(by.approved!.trend).toBeUndefined();
  });

  it("prints no change when the quarter before isn't held", () => {
    for (const f of officeFormFigures({ now: q(2026, 3), before: null })) expect(f.trend).toBeUndefined();
  });
});

describe("approvalPaceWords", () => {
  /** A quarter by its last day, the way the file gives it. */
  const at = (fy: number, quarter: number, approved: number | null): OfficeFormQuarter =>
    q(fy, quarter, { approved, quarterEnd: ["", `${fy - 1}-12-31`, `${fy}-03-31`, `${fy}-06-30`, `${fy}-09-30`][quarter]! });
  const years = (from: number, to: number, approved: (fy: number, quarter: number) => number | null) =>
    Array.from({ length: to - from + 1 }, (_, y) => [1, 2, 3, 4].map((k) => at(from + y, k, approved(from + y, k)))).flat();

  it("gives the newest quarter and the year before by the workday, leaving out weekends and federal holidays", () => {
    // July to September has 64 workdays in 2026 (July 3 and Labor Day off) and in 2025 (July 4 and Labor Day off).
    const rows = [at(2025, 4, 4_124), at(2026, 1, 3_388), at(2026, 2, 472), at(2026, 3, 338), at(2026, 4, 796)];
    expect(approvalPaceWords(rows.at(-1)!, rows)).toBe("It approved 796 in Jul to Sep 2026, about 12 a workday. A year earlier it was 4,124, about 64 a workday.");
  });

  it("ranks the quarter only near an end of a long record, counting a withheld quarter below it", () => {
    const low = years(2024, 2026, (fy, k) => (fy === 2026 && k === 4 ? 100 : 5_000));
    expect(approvalPaceWords(low.at(-1)!, low)).toContain("That's its lowest of the 12 quarters we hold since Oct to Dec 2023.");
    const withheld = years(2024, 2026, (fy, k) => (fy === 2026 && k === 4 ? 100 : fy === 2024 && k === 1 ? null : 5_000));
    expect(approvalPaceWords(withheld.at(-1)!, withheld)).toContain("second lowest of the 12");
    const middle = years(2024, 2026, (fy, k) => fy * 10 + k + (fy === 2026 && k === 4 ? -15 : 0));
    expect(approvalPaceWords(middle.at(-1)!, middle)).not.toContain("quarters we hold");
    const short = low.slice(-8);
    expect(approvalPaceWords(short.at(-1)!, short)).not.toContain("quarters we hold");
  });

  it("says nothing of a withheld quarter, and nothing of a year ago that isn't printed", () => {
    expect(approvalPaceWords(at(2026, 4, null), [])).toBeNull();
    expect(approvalPaceWords(at(2026, 4, 30), [at(2025, 4, null)])).toBe("It approved 30 in Jul to Sep 2026, fewer than one a workday.");
  });
});
