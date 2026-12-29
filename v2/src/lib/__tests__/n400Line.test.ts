import { describe, expect, it } from "vitest";

import { n400Line, replay, type CountryMonth, type N400Quarter } from "@/lib/n400Line";
import { shiftMonth } from "@convex/lib/months";

/** Two years of the country, 1,000 filed and 1,000 decided a month, and two months after the office's last quarter. */
const country = (over: Record<string, Partial<CountryMonth>> = {}, count = 26): CountryMonth[] =>
  Array.from({ length: count }, (_, i) => shiftMonth("2024-10", i)).map((month) => ({ month, received: 1_000, decided: 1_000, ...over[month] }));

/** An office with a tenth of the country's cases: 300 filed and 300 decided a quarter, 900 waiting. */
const office = (over: Record<string, Partial<N400Quarter>> = {}): N400Quarter[] =>
  ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"].map((end) => ({
    end,
    received: 300,
    decided: 300,
    pending: 900,
    ...over[end],
  }));

describe("n400Line", () => {
  it("counts the cases filed before the day and still waiting", () => {
    // 900 wait at the end of November; 100 a month were filed in the five months since July 1, so 400 are ahead.
    const line = n400Line(office(), country(), "2026-07-01")!;
    expect(line).toMatchObject({ ahead: 400, waiting: 900, quarterEnd: "2026-09-30", countedTo: "2026-11" });
    expect(line.speeds.map((s) => [s.key, Math.round(s.perMonth), s.months, s.reaches])).toEqual([
      ["now", 100, 4, "2027-03"],
      ["year", 100, 4, "2027-03"],
      ["before", 100, 4, "2027-03"],
    ]);
  });

  it("shares a filing month out by its days", () => {
    // Filed July 11 of 31 days: 10/31 of July's 100 came in before it.
    expect(n400Line(office(), country(), "2026-07-11")!.ahead).toBe(Math.round(400 + (100 * 10) / 31));
  });

  it("splits a quarter by the country's months, so a rush in one month stays in that month", () => {
    // October 2025 took 8 of every 10 filings of its quarter: filed November 1, the 240 of October are ahead.
    const rush = country({ "2025-10": { received: 8_000 }, "2025-11": { received: 1_000 }, "2025-12": { received: 1_000 } });
    const long = office({ "2026-09-30": { pending: 1_500 } });
    // 1,500 waiting, less the 1,160 filed since November 1: 60 in November and December, 900 to September, 200 after.
    expect(n400Line(long, rush, "2025-11-01")!.ahead).toBe(340);
    expect(n400Line(long, rush, "2025-10-01")!.ahead).toBe(100);
  });

  it("gives the soonest day first, whichever speed is the fastest", () => {
    const slowed = office({ "2026-06-30": { decided: 90 }, "2026-09-30": { decided: 30 } });
    const keys = n400Line(slowed, country(), "2026-09-01")!.speeds.map((s) => s.key);
    expect(keys).toEqual(["before", "year", "now"]);
  });

  it("says the line has passed a day nobody is ahead of, with no date", () => {
    expect(n400Line(office(), country(), "2025-06-15")).toMatchObject({ ahead: 0, speeds: [] });
  });

  it("puts everyone waiting ahead of a case filed after the newest count", () => {
    expect(n400Line(office(), country(), "2026-12-20")!.ahead).toBe(900);
  });

  it("answers nothing when the newest quarter is withheld or under a year is printed", () => {
    expect(n400Line(office({ "2026-09-30": { decided: null } }), country(), "2026-07-01")).toBeNull();
    expect(n400Line(office({ "2025-12-31": { received: null } }), country(), "2026-07-01")).toBeNull();
    expect(n400Line([], country(), "2026-07-01")).toBeNull();
  });
});

describe("replay", () => {
  it("sets what the sum said against how long the line took", () => {
    expect(replay(office(), country(), "2025-09-30")).toEqual({ on: "2025-09-30", said: 9, took: 9, since: 14 });
  });

  it("says when the line still hasn't cleared", () => {
    const stopped = office({ "2025-12-31": { decided: 30 }, "2026-03-31": { decided: 30 }, "2026-06-30": { decided: 30 }, "2026-09-30": { decided: 30 } });
    const got = replay(stopped, country(), "2025-09-30")!;
    expect(got.said).toBe(9);
    expect(got.took).toBeNull();
  });

  it("needs a year of counts before the day", () => {
    expect(replay(office(), country(), "2025-06-30")).toBeNull();
  });
});
