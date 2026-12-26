import { describe, expect, it } from "vitest";

import type { CaseChange } from "@/lib/db/changes";
import { summariseDay } from "@/lib/dailyUpdate";
import { START_JUMP } from "@/lib/monthStart";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine, lastLabel, monthOutcomes, soFarHeading, soFarLabel, startedOn, tallyDay, type DayMove, type TodaySoFar } from "@/lib/todaySoFar";

// 2:47 PM EST on Tue Dec 1 2026 (UTC-5).
const AT_247 = Date.UTC(2026, 11, 1, 19, 47);

const moves: DayMove[] = [
  { from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-04", n: 45 },
  { from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-03", n: 400 },
  { from: "ANALYST REVIEW", to: "Denied", month: "2026-03", n: 6 },
  { from: "ANALYST REVIEW", to: "WITHDRAWN", month: "2026-10", n: 12 },
  // A certification's own lapse is a clock running out, never a decision.
  { from: "CERTIFIED", to: "CERTIFIED - EXPIRED", month: "2024-12", n: 80 },
  // A letter to the employer moves a case but decides nothing.
  { from: "ANALYST REVIEW", to: "SENT REQUEST FOR INFORMATION", month: "2026-03", n: 9 },
  { from: "ANALYST REVIEW", to: "CERTIFIED", month: null, n: 2 },
];

describe("tallyDay", () => {
  it("counts a day's decisions by the change feed's rule, overall and by filing month", () => {
    // Arrange, Act
    const t = tallyDay("2026-12-01", moves);
    // Assert
    expect(t.counts).toEqual({ certified: 447, denied: 6, withdrawn: 12, decided: 465 });
    expect(t.byMonth["2026-04"]).toEqual({ certified: 45, denied: 0, withdrawn: 0, decided: 45 });
    expect(t.byMonth["2024-12"]).toBeUndefined();
    expect(monthOutcomes(t, "2025-01")).toEqual({ certified: 0, denied: 0, withdrawn: 0, decided: 0 });
  });

  it("gives the same counts as the day's own list, row for row", () => {
    // Arrange: the same moves as one row per case, the shape the daily page counts.
    const rows: CaseChange[] = moves.flatMap((m) =>
      Array.from({ length: m.n }, (_, i) => ({
        caseNumber: `G-100-26001-${String(i).padStart(6, "0")}`,
        program: "perm" as const,
        observedOn: "2026-12-01",
        fromStatus: m.from,
        toStatus: m.to,
        isFinal: true,
        employerName: null,
        employerSlug: null,
        jobTitle: null,
        filingDate: m.month ? `${m.month}-15` : null,
      })),
    );
    // Act
    const list = summariseDay("2026-12-01", rows, "perm");
    const tally = tallyDay("2026-12-01", moves);
    // Assert
    expect(tally.counts.certified).toBe(list.certified);
    expect(tally.counts.denied).toBe(list.denied);
    expect(tally.counts.withdrawn).toBe(list.withdrawn);
  });
});

describe("the words on the reading", () => {
  const t = { day: "2026-12-01", asOf: Date.UTC(2026, 11, 1, 19, 45) };

  it("says today and the time of the read", () => {
    expect(soFarLabel(t, AT_247)).toBe("So far today, as of 2:45 PM ET");
  });

  it("names yesterday before 7 AM, while DOL's day is still running", () => {
    // 6:10 AM EST on Dec 2: the DOL day is still Dec 1.
    expect(soFarHeading(t, Date.UTC(2026, 11, 2, 11, 10))).toBe("So far on Tuesday, Dec 1");
  });

  it("names the last whole day so it isn't read as today", () => {
    expect(lastLabel({ day: "2026-11-30" })).toBe("Monday, Nov 30, the whole day");
  });
});

describe("closedLine", () => {
  const at = (month: number, day: number, hourUtc: number) => Date.UTC(2026, month - 1, day, hourUtc);

  it("says nothing on a day DOL works, a count of none included", () => {
    expect(closedLine("2026-12-23", 0, at(12, 23, 19))).toBeNull();
  });

  it("names a weekend, a holiday and a day closed by executive order", () => {
    expect(closedLine("2026-12-26", 0, at(12, 26, 13))).toBe("DOL is closed today, Saturday.");
    expect(closedLine("2026-12-25", 0, at(12, 25, 15))).toBe("DOL is closed today for Christmas Day.");
    expect(closedLine("2026-12-24", 0, at(12, 24, 15))).toBe("DOL is closed today by executive order.");
  });

  it("counts what came out anyway", () => {
    expect(closedLine("2026-12-26", 1203, at(12, 26, 20))).toBe("DOL is closed today, Saturday. 1,203 still came out.");
  });

  it("names the day before 7 AM on Monday, while DOL's day is still Sunday's", () => {
    expect(closedLine("2026-12-27", 0, at(12, 28, 10))).toBe("DOL was closed on Sunday, Dec 27.");
  });

  it("goes by the work's own rule: LCAs went out on Dec 24 2026", () => {
    expect(closedLine("2026-12-24", 0, at(12, 24, 15), isLcaWorkday)).toBeNull();
    expect(closedLine("2026-12-25", 0, at(12, 25, 15), isLcaWorkday)).toBe("DOL is closed today for Christmas Day.");
  });
});

describe("startedOn", () => {
  const reading = (todayN: number, lastN: number): TodaySoFar => ({
    now: AT_247,
    day: "2026-12-01",
    asOf: AT_247,
    today: tallyDay("2026-12-01", [{ from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-04", n: todayN }]),
    last: tallyDay("2026-11-30", [{ from: "ANALYST REVIEW", to: "CERTIFIED", month: "2026-04", n: lastN }]),
  });

  it("says a month started today once DOL has decided the start's worth of it", () => {
    expect(startedOn("2026-04", reading(START_JUMP, 3))).toEqual({ day: "2026-12-01", decided: START_JUMP, soFar: true });
  });

  it("dates the start to the last whole day when that day reached it", () => {
    expect(startedOn("2026-04", reading(10, START_JUMP + 5))).toEqual({ day: "2026-11-30", decided: START_JUMP + 15, soFar: true });
  });

  it("counts withdrawals out: they're the employer's act", () => {
    const t: TodaySoFar = {
      now: AT_247,
      day: "2026-12-01",
      asOf: AT_247,
      today: tallyDay("2026-12-01", [{ from: "ANALYST REVIEW", to: "WITHDRAWN", month: "2026-04", n: 200 }]),
      last: null,
    };
    expect(startedOn("2026-04", t)).toBeNull();
  });

  it("says nothing before the month reaches it", () => {
    expect(startedOn("2026-04", reading(12, 8))).toBeNull();
    expect(startedOn("2026-04", null)).toBeNull();
  });
});

describe("startedSentence", () => {
  it("says the month started today, with the count so far and the read's time", async () => {
    const { startedSentence } = await import("@/lib/todaySoFar");
    expect(startedSentence("April 2026", { day: "2026-12-01", decided: 52, soFar: true }, { day: "2026-12-01", asOf: AT_247 }, AT_247)).toBe(
      "DOL started April 2026 today: 52 of its cases certified or denied so far, as of 2:47 PM ET.",
    );
  });

  it("names the day when it was the last whole day", async () => {
    const { startedSentence } = await import("@/lib/todaySoFar");
    expect(startedSentence("April 2026", { day: "2026-11-30", decided: 70, soFar: false }, { day: "2026-12-01", asOf: AT_247 }, AT_247)).toBe(
      "DOL started April 2026 on Monday, Nov 30: 70 of its cases certified or denied.",
    );
  });
});
