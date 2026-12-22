import { describe, expect, it } from "vitest";

import { officeFormFigures, officeFormHere, type OfficeFormQuarter } from "../officeFormCounts";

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
