import { describe, expect, it } from "vitest";

import { addSectorMonths, sectorMonths, sectorTotals } from "@/lib/warnIndustry";

const rows = [
  { month: "2026-10", industry: "721110 - Hotels", state: "CA", notices: 2, workers: 80 },
  { month: "2026-11", industry: "Accommodation and Food Services", state: "NY", notices: 3, workers: 40 },
  { month: "2026-11", industry: "something else", state: "NY", notices: 1, workers: 5 },
  { month: "2026-11", industry: "23", state: "CA", notices: 4, workers: 90 },
];

describe("industry notices by month", () => {
  it("every month added up is the whole record's totals", () => {
    const packed = sectorMonths(rows);
    expect(addSectorMonths(packed, packed.months)).toEqual(sectorTotals(rows));
  });

  it("a month alone counts only its own notices and states", () => {
    const packed = sectorMonths(rows);
    const one = addSectorMonths(packed, packed.months.slice(0, 1));
    expect(one).toMatchObject({ named: 2, unclassified: 0, states: 1 });
    expect(one.sectors).toEqual([{ name: "Accommodation and Food Services", notices: 2, workers: 80 }]);
  });
});
