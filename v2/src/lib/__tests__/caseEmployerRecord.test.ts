import { describe, expect, it } from "vitest";

import { lcaRecord, LCA_RECENT_YEARS } from "../caseEmployerRecord";

// Totals and the share worked by hand: certified 50+60+70+80+90+100+10 = 460, denied 1+0+2+1+0+1+0 = 5, withdrawn
// 2+1+3+0+4+2+0 = 12; certified over decisions 460 / 465 = 0.98925, printed to three decimals as 0.989.
const YEARS = [
  { fy: 2020, certified: 50, denied: 1, withdrawn: 2 },
  { fy: 2021, certified: 60, denied: 0, withdrawn: 1 },
  { fy: 2022, certified: 70, denied: 2, withdrawn: 3 },
  { fy: 2023, certified: 80, denied: 1, withdrawn: 0 },
  { fy: 2024, certified: 90, denied: 0, withdrawn: 4 },
  { fy: 2025, certified: 100, denied: 1, withdrawn: 2 },
  { fy: 2026, certified: 10, denied: 0, withdrawn: 0 },
];

describe("an employer's H-1B LCAs on a case page", () => {
  it("adds up every year, and gives the share certified over the LCAs DOL decided", () => {
    const r = lcaRecord(YEARS, 30)!;
    expect(r).toMatchObject({ fromFy: 2020, toFy: 2026, certified: 460, denied: 5, withdrawn: 12, certifiedShare: 0.989 });
  });

  it("lists the newest five years, newest first, a year with none in the span as zeros", () => {
    expect(LCA_RECENT_YEARS).toBe(5);
    const gap = YEARS.filter((y) => y.fy !== 2024);
    expect(lcaRecord(gap, 30)!.recent.map((y) => [y.fy, y.certified])).toEqual([
      [2026, 10],
      [2025, 100],
      [2024, 0],
      [2023, 80],
      [2022, 70],
    ]);
  });

  it("gives no share under the floor, and no record at all without an LCA", () => {
    expect(lcaRecord([{ fy: 2025, certified: 10, denied: 1, withdrawn: 0 }], 30)!.certifiedShare).toBeNull();
    expect(lcaRecord([], 30)).toBeNull();
    expect(lcaRecord([{ fy: 2025, certified: 0, denied: 0, withdrawn: 0 }], 30)).toBeNull();
  });

  it("never stretches the recent years before the first one on file", () => {
    expect(lcaRecord([{ fy: 2025, certified: 3, denied: 0, withdrawn: 0 }, { fy: 2026, certified: 4, denied: 0, withdrawn: 1 }], 30)!.recent.map((y) => y.fy)).toEqual([
      2026, 2025,
    ]);
  });
});
