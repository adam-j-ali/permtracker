/**
 * One USCIS posted row at every office that has posted it: each office's line, and which offices post it now. An
 * office whose last figure is older than USCIS's newest posting has stopped posting the row, so that figure is history
 * and never "now" (O petitions moved from the California and Vermont Service Centers to Service Center Operations
 * between the July 28 and September 5, 2025 postings).
 */
import { describe, expect, it } from "vitest";

import { officeMove, officeTimes, postedRange, postedWords, sinceFirst, type PostedReading } from "@/lib/postedOffices";

const r = (office: string, published: string, months: number | null, extra: Partial<PostedReading> = {}): PostedReading => ({
  office,
  officeLabel: { CSC: "California Service Center", ESC: "Vermont Service Center", SCD: "Service Center Operations (SCOPS)" }[office] ?? null,
  published,
  months,
  postedText: months === null ? "See notes" : `${months} Months`,
  requestDate: null,
  ...extra,
});

/** The shape of the real O petition rows: two centers until July 2025, then Service Center Operations alone. */
const O_ROWS: PostedReading[] = [
  r("CSC", "2022-03-14", 2),
  r("CSC", "2025-07-28", 10.5),
  r("ESC", "2022-03-14", 1.15, { postedText: "5 Weeks" }),
  r("ESC", "2025-07-28", 8.5),
  r("SCD", "2025-09-05", 7),
  r("SCD", "2026-10-19", 14.5),
  r("SCD", "2026-11-20", 16, { requestDate: "2025-05-04" }),
];

describe("officeTimes", () => {
  it("draws each office's line oldest first, and calls current only an office that posted in the newest posting", () => {
    const t = officeTimes(O_ROWS, "2026-11-20")!;
    expect(t.published).toBe("2026-11-20");
    expect(t.now.map((l) => l.office)).toEqual(["SCD"]);
    expect(t.now[0]!.points).toEqual([["2025-09-05", 7], ["2026-10-19", 14.5], ["2026-11-20", 16]]);
    expect(t.now[0]!.current).toBe(true);
    expect(t.ended.map((l) => [l.office, l.last.published, l.last.months, l.current])).toEqual([
      ["CSC", "2025-07-28", 10.5, false],
      ["ESC", "2025-07-28", 8.5, false],
    ]);
  });

  it("names each office as USCIS does, the code where it gives no name, and keeps the newest case inquiry date", () => {
    const t = officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 3)], "2026-11-20")!;
    expect(t.now.map((l) => l.name)).toEqual(["Service Center Operations (SCOPS)", "XYZ"]);
    expect(t.now[0]!.last).toEqual({ published: "2026-11-20", months: 16, text: "16 months", requestDate: "2025-05-04" });
    expect(t.now[0]!.first).toEqual({ published: "2025-09-05", months: 7, text: "7 months" });
  });

  it("lists the offices posting now slowest first, and those that stopped by their last posting, newest first", () => {
    const t = officeTimes(
      [r("A", "2026-11-20", 4), r("B", "2026-11-20", 9), r("C", "2024-01-02", 5), r("D", "2025-06-16", 6)],
      "2026-11-20",
    )!;
    expect(t.now.map((l) => l.office)).toEqual(["B", "A"]);
    expect(t.ended.map((l) => l.office)).toEqual(["D", "C"]);
  });

  it("leaves out postings that print a note instead of a figure, so an office's last figure is its last number", () => {
    const t = officeTimes([r("SCD", "2026-10-19", 14.5), r("SCD", "2026-11-20", null)], "2026-11-20")!;
    expect(t.now).toEqual([]);
    expect(t.ended[0]!.points).toEqual([["2026-10-19", 14.5]]);
    expect(t.ended[0]!.last.published).toBe("2026-10-19");
  });

  it("holds every office as history when USCIS's newest posting printed none of them", () => {
    const t = officeTimes(O_ROWS, "2026-12-15")!;
    expect(t.published).toBe("2026-12-15");
    expect(t.now).toEqual([]);
    expect(t.ended.map((l) => l.office)).toEqual(["SCD", "CSC", "ESC"]);
  });

  it("takes the rows' own newest posting when USCIS's isn't given, and reads in any order", () => {
    const t = officeTimes([...O_ROWS].reverse(), null)!;
    expect(t.published).toBe("2026-11-20");
    expect(t.now.map((l) => l.office)).toEqual(["SCD"]);
    expect(t.since).toBe("2022-03-14");
  });

  it("is null with no figure to draw", () => {
    expect(officeTimes([], "2026-11-20")).toBeNull();
    expect(officeTimes([r("SCD", "2026-11-20", null)], "2026-11-20")).toBeNull();
  });
});

describe("sinceFirst", () => {
  it("sets the newest figure against the line's first, dated, never as a span of months", () => {
    const [now] = officeTimes(O_ROWS, "2026-11-20")!.now;
    expect(sinceFirst(now!)).toEqual({ text: "up from 7 months on September 5, 2025", dir: "up", tone: "bad" });
  });

  it("calls a shorter wait good and an unchanged one level", () => {
    const down = officeTimes([r("SCD", "2026-01-14", 9.5), r("SCD", "2026-11-20", 6)], "2026-11-20")!.now[0]!;
    expect(sinceFirst(down)).toEqual({ text: "down from 9.5 months on January 14, 2026", dir: "down", tone: "good" });
    const same = officeTimes([r("SCD", "2026-01-14", 6), r("SCD", "2026-11-20", 6)], "2026-11-20")!.now[0]!;
    expect(sinceFirst(same)).toMatchObject({ text: "the same on January 14, 2026", dir: "level", tone: "neutral" });
  });

  it("says nothing for a line of one posting", () => {
    expect(sinceFirst(officeTimes([r("SCD", "2026-11-20", 16)], "2026-11-20")!.now[0]!)).toBeNull();
  });
});

describe("postedWords", () => {
  it("says USCIS's own figure in a sentence's case, weeks and days included", () => {
    expect(postedWords("16 Months", 16)).toBe("16 months");
    expect(postedWords("1 Month", 1)).toBe("1 month");
    expect(postedWords("5 Weeks", 1.15)).toBe("5 weeks");
    expect(postedWords("15 Days", 0.49)).toBe("15 days");
  });

  it("falls back to the months when USCIS's words aren't a figure and a unit", () => {
    expect(postedWords("See notes", 4.5)).toBe("4.5 months");
    expect(postedWords(null, 1)).toBe("1 month");
  });
});

describe("postedRange", () => {
  it("gives one office's figure in USCIS's words, and several offices' as a range, or one figure when they agree", () => {
    expect(postedRange(officeTimes(O_ROWS, "2026-11-20")!.now)).toBe("16 months");
    expect(postedRange(officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 9.5)], "2026-11-20")!.now)).toBe("9.5 to 16 months");
    expect(postedRange(officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 16)], "2026-11-20")!.now)).toBe("16 months");
  });
});

describe("officeMove", () => {
  it("dates the hand-over from the centers that stopped to the office that posts now", () => {
    expect(officeMove(officeTimes(O_ROWS, "2026-11-20"))).toEqual({
      since: "2025-09-05",
      under: "Service Center Operations (SCOPS)",
      until: "2025-07-28",
      centers: "the California Service Center and the Vermont Service Center",
      several: true,
    });
  });

  it("says nothing when the offices overlapped, none stopped, or several post now", () => {
    expect(officeMove(officeTimes([r("CSC", "2025-07-28", 10), r("SCD", "2025-06-16", 7), r("SCD", "2026-11-20", 16)], "2026-11-20"))).toBeNull();
    expect(officeMove(officeTimes([r("SCD", "2026-11-20", 16)], "2026-11-20"))).toBeNull();
    expect(officeMove(officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 9)], "2026-11-20"))).toBeNull();
    expect(officeMove(null)).toBeNull();
  });
});
