import { describe, expect, it } from "vitest";

import { easterSunday, hourAnswer, pastDays, weekdayOf, type DayHours } from "../airportDates";

const FIRST = "2023-05-03";
const LAST = "2026-12-27";

describe("which past days answer for a landing date", () => {
  it("takes the same weekday three times a year for an ordinary date", () => {
    const { holiday, days } = pastDays("2027-03-10", FIRST, LAST);
    expect(holiday).toBeNull();
    // 2023's March is before the first day held.
    expect(days).toEqual([
      "2024-03-06", "2024-03-13", "2024-03-20",
      "2025-03-05", "2025-03-12", "2025-03-19",
      "2026-03-04", "2026-03-11", "2026-03-18",
    ]);
    expect(days.every((d) => weekdayOf(d) === weekdayOf("2027-03-10"))).toBe(true);
  });

  it("never takes a day outside what's held or on and after the date", () => {
    expect(pastDays("2023-05-10", FIRST, LAST).days).toEqual([]);
    expect(pastDays("2026-09-08", FIRST, "2024-09-03").days).toEqual(["2023-08-29", "2023-09-05", "2023-09-12", "2024-09-03"]);
  });

  it("follows Thanksgiving, not the date", () => {
    // The Sunday after Thanksgiving 2027 is Nov 28.
    const got = pastDays("2027-11-28", FIRST, LAST);
    expect(got).toEqual({ holiday: "Thanksgiving", days: ["2023-11-26", "2024-12-01", "2025-11-30", "2026-11-29"].filter((d) => d <= LAST) });
  });

  it("follows Easter, which moves by weeks", () => {
    expect([2024, 2025, 2026].map(easterSunday)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05"]);
    // Good Friday 2027 is March 26.
    expect(pastDays("2027-03-26", FIRST, LAST)).toEqual({ holiday: "Easter and spring break", days: ["2024-03-29", "2025-04-18", "2026-04-03"] });
  });

  it("keeps a January date with the Christmas before it", () => {
    // Saturday Jan 2 2027 is 8 days after Christmas 2026: the Saturdays nearest 8 days after each earlier Christmas.
    expect(pastDays("2027-01-02", FIRST, LAST)).toEqual({ holiday: "Christmas and New Year", days: ["2023-12-30", "2025-01-04", "2026-01-03"].filter((d) => d <= LAST) });
  });

  it("takes the landing's weekday in each Fourth of July stretch", () => {
    // Friday July 2 2027, two days before the Fourth.
    expect(pastDays("2027-07-02", FIRST, LAST)).toEqual({ holiday: "the Fourth of July", days: ["2023-06-30", "2024-07-05", "2025-07-04", "2026-07-03"] });
  });
});

describe("what those days say for one hour", () => {
  // Hour, non-US passengers and summed minutes, US citizens and summed minutes.
  const held = new Map<string, DayHours>(
    [20, 30, 40, 50, 90].map((m, i) => [`d${i}`, [14, 100, 100 * m, 0, 0, 15, 5, 25, 0, 0]] as const),
  );

  it("weights the average by passengers and leaves the worst fifth out of 'usually up to'", () => {
    expect(hourAnswer(held, ["d0", "d1", "d2", "d3", "d4"], 14, "non")).toEqual({ days: 5, average: 46, upTo: 50, passengers: 500 });
  });

  it("says the longest day when there are too few, and nothing when nobody landed", () => {
    expect(hourAnswer(held, ["d0", "d4", "missing"], 14, "non")).toEqual({ days: 2, average: 55, upTo: 90, passengers: 200 });
    expect(hourAnswer(held, ["d0"], 14, "us")).toBeNull();
    expect(hourAnswer(held, ["d0"], 3, "non")).toBeNull();
  });
});
