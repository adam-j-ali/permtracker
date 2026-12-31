/**
 * The court clock (src/lib/courtClock.ts): a case's days open beside its court's median. A wrong count or a wrong side
 * of the median would tell someone waiting on a court that their case is ahead of or behind the court when it isn't.
 */
import { describe, expect, it } from "vitest";

import { courtClock, courtClockWords, hearingClockStart, savedCaseCourtClock } from "@/lib/courtClock";

describe("courtClock", () => {
  it("counts calendar days from the start to today, daylight saving included", () => {
    expect(courtClock("2025-12-14", "2026-12-14", 600)?.days).toBe(365);
    // Across the March change: a day is a day, never 23 hours.
    expect(courtClock("2026-03-07", "2026-03-09", 600)?.days).toBe(2);
    expect(courtClock("2024-02-28", "2024-03-01", 600)?.days).toBe(2);
    expect(courtClock("2026-12-14", "2026-12-14", 600)?.days).toBe(0);
  });

  it("is null when either side isn't known", () => {
    expect(courtClock("2026-12-15", "2026-12-14", 600)).toBeNull();
    expect(courtClock("2026-02-30", "2026-12-14", 600)).toBeNull();
    expect(courtClock("", "2026-12-14", 600)).toBeNull();
    expect(courtClock(null, "2026-12-14", 600)).toBeNull();
    expect(courtClock("2025-01-01", "2026-12-14", null)).toBeNull();
    expect(courtClock("2025-01-01", "2026-12-14", 0)).toBeNull();
  });
});

describe("courtClockWords", () => {
  const clock = (start: string, median: number, atLeast = false) => courtClock(start, "2026-12-14", median, atLeast)!;

  it("says how far past the median a case is", () => {
    const w = courtClockWords(clock("2024-12-14", 600), 2026);
    expect(w.headline).toBe("Open 730 days. Half of this court's cases took 600 days or less.");
    expect(w.detail).toContain("Half the cases this court decided in FY2026 took 600 days or less");
    expect(w.detail).toContain("open 130 days longer than that");
  });

  it("says how far short of the median a case is", () => {
    expect(courtClockWords(clock("2025-12-14", 600), 2026).detail).toContain("This case is 235 days short of it.");
  });

  it("says when a case is exactly at the median", () => {
    expect(courtClockWords(clock("2025-12-14", 365), 2026).detail).toContain("open exactly that long");
  });

  it("never puts a floor on the short side of the median", () => {
    const w = courtClockWords(clock("2025-12-14", 600, true), 2026);
    expect(w.headline).toBe("Open at least 365 days. Half of this court's cases took 600 days or less.");
    expect(w.detail).not.toContain("short of it");
    expect(w.detail).toContain("may have been open longer");
  });

  it("says a floor past the median is at least that far past", () => {
    expect(courtClockWords(clock("2024-12-14", 600, true), 2026).detail).toContain("open at least 130 days longer than that");
  });

  it("says one day, never one days", () => {
    expect(courtClockWords(clock("2026-12-13", 1), 2026).headline).toBe("Open 1 day. Half of this court's cases took 1 day or less.");
  });
});

describe("savedCaseCourtClock", () => {
  const today = "2026-12-14";
  const courtHearings = [{ date: "2026-01-05" }, { date: "2027-01-05" }];

  it("counts from the Notice to Appear when the case keeps one, else from the first hearing as a floor", () => {
    expect(savedCaseCourtClock({ noticeToAppearDate: "2025-12-14", courtHearings }, today, 600)).toMatchObject({ days: 365, atLeast: false, fromNotice: true });
    expect(savedCaseCourtClock({ courtHearings }, today, 600)).toMatchObject({ days: 343, atLeast: true });
  });

  it("stops once a judge decided the case, and counts again once it's sent back", () => {
    const decided = { noticeToAppearDate: "2025-12-14", asylumJudgeDecisionDate: "2026-06-01" };
    expect(savedCaseCourtClock(decided, today, 600)).toBeNull();
    expect(savedCaseCourtClock({ ...decided, asylumRemandDate: "2026-09-01" }, today, 600)?.days).toBe(365);
  });
});

describe("hearingClockStart", () => {
  const today = "2026-12-14";

  it("starts from the earliest hearing on or before today while one is still ahead", () => {
    const hearings = [{ date: "2026-12-20" }, { date: "2025-03-01" }, { date: "2026-01-05" }];
    expect(hearingClockStart(hearings, today)).toBe("2025-03-01");
    expect(hearingClockStart([{ date: today }], today)).toBe(today);
  });

  it("has no start when no hearing has come yet, or none is ahead", () => {
    expect(hearingClockStart([{ date: "2026-12-20" }], today)).toBeNull();
    expect(hearingClockStart([{ date: "2025-03-01" }], today)).toBeNull();
    expect(hearingClockStart([], today)).toBeNull();
    expect(hearingClockStart(undefined, today)).toBeNull();
  });
});
