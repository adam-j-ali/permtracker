import { describe, expect, it } from "vitest";

import { buildI485Change, lineChange, rangeOf, type I485ChangeRow } from "../change";

const SEP = "2026-09-03";
const OCT = "2026-10-05";
const NOV = "2026-11-09";
const row = (as_of: string, country: string, category: string, pd_year: string, c: number | string, s: number | string = 0): I485ChangeRow => ({
  as_of,
  country,
  category,
  pd_year,
  c,
  s,
});

// USCIS's own figures, read from its October and November 2026 workbooks: EB-2 rest of the world, available.
const EB2_ROW = [
  row(SEP, "Rest of the World", "EB2", "2023", 7100),
  row(OCT, "Rest of the World", "EB2", "2023", 6862),
  row(NOV, "Rest of the World", "EB2", "2023", 6037),
  row(OCT, "Rest of the World", "EB2", "2024", 17620),
  row(NOV, "Rest of the World", "EB2", "2024", 15567),
];
// EB-4 rest of the world, the line totals USCIS printed: September, October, November.
const EB4_ROW = [row(SEP, "Rest of the World", "EB4", "2020", 43892), row(OCT, "Rest of the World", "EB4", "2020", 2379), row(NOV, "Rest of the World", "EB4", "2020", 62628)];

describe("what moved between the two newest I-485 inventory releases", () => {
  it("gives each priority-date year's count in both releases and its change", () => {
    const change = lineChange(buildI485Change(EB2_ROW), "Rest of the World", "EB2");
    expect(change?.prevAsOf).toBe(OCT);
    expect(change?.asOf).toBe(NOV);
    expect(change?.years).toEqual([
      { year: 2023, prev: [6862, 6862], now: [6037, 6037], moved: { counted: -825, approximate: false, onlyWithheld: false } },
      { year: 2024, prev: [17620, 17620], now: [15567, 15567], moved: { counted: -2053, approximate: false, onlyWithheld: false } },
    ]);
    expect(change?.total.moved).toEqual({ counted: -2878, approximate: false, onlyWithheld: false });
  });

  it("totals the line in every release held, the oldest first", () => {
    const change = lineChange(buildI485Change(EB2_ROW), "Rest of the World", "EB2");
    expect(change?.releases).toEqual([
      { asOf: SEP, total: [7100, 7100] },
      { asOf: OCT, total: [24482, 24482] },
      { asOf: NOV, total: [21604, 21604] },
    ]);
    expect(change?.oddRelease).toBeNull();
  });

  it("names a release whose total sits under half of both its neighbours, so the swing isn't read as cases moving", () => {
    const change = lineChange(buildI485Change(EB4_ROW), "Rest of the World", "EB4");
    expect(change?.oddRelease).toBe(OCT);
    expect(change?.total.moved.counted).toBe(60249);
  });

  it("names none with only two releases, or when the earlier one is merely lower", () => {
    expect(lineChange(buildI485Change(EB4_ROW.slice(1)), "Rest of the World", "EB4")?.oddRelease).toBeNull();
    const lower = [row(SEP, "India", "EB1", "2023", 1000), row(OCT, "India", "EB1", "2023", 600), row(NOV, "India", "EB1", "2023", 1100)];
    expect(lineChange(buildI485Change(lower), "India", "EB1")?.oddRelease).toBeNull();
  });

  it("names none on a small line, where a few applications swing it (India EW-3: 26, 0, 13)", () => {
    const small = [row(SEP, "India", "EW3", "2022", 26), row(OCT, "India", "EW3", "2022", 0), row(NOV, "India", "EW3", "2022", 13)];
    expect(lineChange(buildI485Change(small), "India", "EW3")?.oddRelease).toBeNull();
  });

  it("reads withheld cells as 1 to 10 each, and a change beside them as approximate", () => {
    expect(rangeOf(15, 2)).toEqual([17, 35]);
    const rows = [row(OCT, "China", "EB3", "2022", 0, 1), row(NOV, "China", "EB3", "2022", 40), row(OCT, "China", "EB3", "2023", 0, 7), row(NOV, "China", "EB3", "2023", 0, 7)];
    expect(lineChange(buildI485Change(rows), "China", "EB3")?.years).toEqual([
      { year: 2022, prev: [1, 10], now: [40, 40], moved: { counted: 40, approximate: true, onlyWithheld: false } },
      { year: 2023, prev: [7, 70], now: [7, 70], moved: { counted: 0, approximate: true, onlyWithheld: true } },
    ]);
  });

  it("keeps only the three newest releases, takes counts written as strings, and leaves out a row with no country", () => {
    const table = buildI485Change([
      row("2026-08-05", "India", "EB2", "2013", 9),
      row(SEP, "India", "EB2", "2013", "10"),
      row(OCT, "India", "EB2", "2013", "12"),
      row(NOV, "India", "EB2", "2013", "11"),
      row(OCT, "", "EB3", "2024", 15),
    ]);
    expect(table.releases).toEqual([SEP, OCT, NOV]);
    expect(Object.keys(table.lines)).toEqual(["India|EB2"]);
    expect(lineChange(table, "India", "EB2")?.years).toEqual([{ year: 2013, prev: [12, 12], now: [11, 11], moved: { counted: -1, approximate: false, onlyWithheld: false } }]);
  });

  it("puts Prior Years first and drops a year empty in both releases", () => {
    const rows = [row(OCT, "India", "EB2", "prior", 5), row(NOV, "India", "EB2", "prior", 4), row(OCT, "India", "EB2", "2014", 0), row(NOV, "India", "EB2", "2014", 0), row(NOV, "India", "EB2", "2013", 3)];
    expect(lineChange(buildI485Change(rows), "India", "EB2")?.years.map((y) => y.year)).toEqual([0, 2013]);
  });

  it("answers nothing with one release, or for a line neither release holds", () => {
    expect(lineChange(buildI485Change(EB2_ROW.filter((r) => r.as_of === NOV)), "Rest of the World", "EB2")).toBeNull();
    expect(lineChange(buildI485Change(EB2_ROW), "Mexico", "EB2")).toBeNull();
  });
});
