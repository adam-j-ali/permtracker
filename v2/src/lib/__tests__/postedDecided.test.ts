import { describe, expect, it } from "vitest";

import { postedDecided, postedOn, ranOutOn, type PostedPoint } from "@/lib/postedDecided";
import type { SampleMonthsDoc } from "@/lib/uscisSample";

const point = (published: string, months: number, office = "A", subtype = "S"): PostedPoint => ({ published, months, office, subtype });

describe("which posting stands for a day", () => {
  const points = [point("2025-01-10", 8), point("2025-02-10", 9), point("2024-09-01", 30, "B")];
  it("takes the newest posting out by that day", () => {
    expect(postedOn(points, "2025-01-15")?.months).toBe(8);
    expect(postedOn(points, "2025-02-10")?.months).toBe(9);
  });
  it("drops a posting older than 75 days", () => {
    expect(postedOn(points, "2024-11-15")?.months).toBe(30);
    expect(postedOn(points, "2025-06-01")).toBeNull();
  });
  it("takes the longest and says what differed", () => {
    expect(postedOn([point("2025-01-10", 8), point("2025-01-10", 12, "B")], "2025-01-15")).toEqual({ months: 12, differs: "office" });
    expect(postedOn([point("2025-01-10", 8), point("2025-01-10", 12, "A", "T")], "2025-01-15")?.differs).toBe("category");
  });
});

describe("the day a posted time runs out", () => {
  it("counts from the month's last day", () => {
    expect(ranOutOn("2025-01", 6)).toBe("2025-08-02");
    expect(ranOutOn("2024-02", 1)).toBe("2024-03-30");
  });
});

describe("which months are shown", () => {
  const month = () => ({ _whole: 1, "I-90": { counted: 100, walked_cases: 100, drawn_cases: 0, rest_unknown: false, rest_share: null, groups: { waiting: { share: 0.2 } } } });
  const doc = (asOf: string, months: string[]) => ({ as_of: asOf, groups: [], by_month: Object.fromEntries(months.map((m) => [m, month()])) }) as unknown as SampleMonthsDoc;
  const months = (asOf: string, held: string[]) => postedDecided(doc(asOf, held), "I-90", held.map((m) => point(`${m}-01`, 6))).map((r) => r.month);

  it("waits for the last filer's time to run out, the day itself counting", () => {
    expect(months("2025-08-01", ["2025-01"])).toEqual([]);
    expect(months("2025-08-02", ["2025-01"])).toEqual(["2025-01"]);
  });
  it("drops a month a year after its time ran out", () => {
    expect(months("2026-08-01", ["2025-01"])).toEqual(["2025-01"]);
    expect(months("2026-08-02", ["2025-01"])).toEqual([]);
  });
  it("starts at January 2024 and lists the newest first", () => {
    expect(months("2024-12-31", ["2023-12", "2024-01", "2024-02"])).toEqual(["2024-02", "2024-01"]);
  });
  it("leaves out a form whose statuses stick", () => {
    expect(postedDecided(doc("2025-09-01", ["2025-01"]), "I-765", [point("2025-01-01", 6)])).toEqual([]);
  });
});
