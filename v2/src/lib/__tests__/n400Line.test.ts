import { describe, expect, it } from "vitest";

import { shiftMonth } from "@convex/lib/months";
import { estimateN400Line, monthsToHalf, movedAnswer, officeMonthly, replay, waitingAhead, yearAhead, type CountryMonth, type N400Quarter } from "@/lib/n400Line";
import { answerWords, filedMonthWords, growthWords } from "@/lib/n400Words";

const FIRST = "2024-10";
const MONTHS = 26;

/** The country: 1,000 filed and 1,000 decided a month, everything filed ten months back or more decided, nothing since. */
const country = (over: Partial<CountryMonth> = {}): CountryMonth[] =>
  Array.from({ length: MONTHS }, (_, i) => ({ month: shiftMonth(FIRST, i), received: 1_000, decided: 1_000, done: i < MONTHS - 10 ? 1 : 0, ...over }));

const ENDS = ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];

/** An office with a tenth of the country's cases: 300 filed and 300 decided a quarter, 1,000 waiting (ten months of filings). */
const office = (over: Record<string, Partial<N400Quarter>> = {}): N400Quarter[] =>
  ENDS.map((end) => ({ end, received: 300, decided: 300, pending: 1_000, ...over[end] }));

const halves = (line: ReturnType<typeof n400Line>) => Object.fromEntries(line!.speeds.map((s) => [s.key, s.half]));

describe("n400Line", () => {
  it("counts who's ahead, and the month the line gets there at a steady speed", () => {
    // Ten months wait at the end of November 2026, so the front is at February's start. Filed July 16: 550 ahead, 100 a month.
    const line = estimateN400Line(office(), country(), "2026-07-16")!;
    expect(line).toMatchObject({ waiting: 1_000, quarterEnd: "2026-09-30", countedTo: "2026-11" });
    expect(line.ahead / 100).toBeCloseTo(5.5, 0);
    expect(halves(line)).toEqual({ now: "2027-05", year: "2027-05", before: "2027-05" });
  });

  it("puts an office with more waiting further back than the country", () => {
    const usual = estimateN400Line(office(), country(), "2026-07-16")!;
    const behind = estimateN400Line(office({ "2026-09-30": { pending: 1_300 } }), country(), "2026-07-16")!;
    expect(behind.front < usual.front).toBe(true);
    expect(behind.ahead).toBeGreaterThan(usual.ahead);
    expect(halves(behind).now! > halves(usual).now!).toBe(true);
  });

  it("takes twice as long at half the speed, soonest first", () => {
    const slowed = office({ "2026-09-30": { decided: 150 } });
    const line = estimateN400Line(slowed, country(), "2026-07-16")!;
    const speed = (key: string) => line.speeds.find((s) => s.key === key)!;
    expect(speed("now").perMonth).toBe(50);
    expect(speed("before").perMonth).toBe(100);
    expect(line.speeds.map((s) => s.key)).toEqual(["before", "year", "now"]);
    expect(speed("now").half! > speed("year").half!).toBe(true);
  });

  it("says how the line grows, and how long someone filing now waits, by the last year", () => {
    const steady = estimateN400Line(office(), country(), "2026-11-15")!;
    expect(yearAhead(steady)).toEqual({ received: 100, decided: 100, change: 0, waiting: 1_000, by: "2027-11" });
    expect(growthWords(steady, "this office")).toContain("holding steady at about 1,000");
    // Ten months of cases wait and nobody new is decided early: someone filing in the last month waits those ten months.
    expect(monthsToHalf(steady)).toBe(10);
    // A year at half the speed takes 100 in and 50 out a month: 600 more waiting by the next November.
    const halfSpeed = office(Object.fromEntries(ENDS.slice(-4).map((end) => [end, { decided: 150 }])));
    const slow = estimateN400Line(halfSpeed, country(), "2026-11-15")!;
    expect(yearAhead(slow)!.change).toBeGreaterThan(40);
    expect(growthWords(slow, "this office")).toMatch(/its line grew by about \d+ a month\. Another year like it would leave about [\d,]+ waiting in November 2027/);
    expect(monthsToHalf(slow)!).toBeGreaterThan(monthsToHalf(steady)!);
  });

  it("splits a quarter by the country's months, so a rush stays in the month it came in", () => {
    const rush = country().map((m) => (m.month === "2026-04" ? { ...m, received: 8_000 } : m));
    const steady = estimateN400Line(office(), country(), "2026-05-01")!.ahead;
    const rushed = estimateN400Line(office(), rush, "2026-05-01")!.ahead;
    expect(rushed).toBeGreaterThan(steady);
  });

  it("leaves out an office's quarters from before the country's months", () => {
    const older = { end: "2019-06-30", received: 9_000, decided: 9_000, pending: 50_000 };
    expect(estimateN400Line([older, ...office()], country(), "2026-05-01")).toEqual(estimateN400Line(office(), country(), "2026-05-01"));
  });

  it("gives no month for people nearly all decided already, and none past ten years", () => {
    expect(estimateN400Line(office(), country(), "2025-01-10")!.done).toBe(1);
    const stopped = office({ "2026-09-30": { decided: 3 } });
    expect(halves(estimateN400Line(stopped, country(), "2026-11-20")).now).toBeNull();
  });

  it("answers nothing when a cell of the last year is withheld, or a month of the country's is missing", () => {
    expect(estimateN400Line(office({ "2026-09-30": { decided: null } }), country(), "2026-07-01")).toBeNull();
    expect(estimateN400Line(office({ "2025-12-31": { received: null } }), country(), "2026-07-01")).toBeNull();
    expect(estimateN400Line(office(), country().filter((m) => m.month !== "2026-02"), "2026-07-01")).toBeNull();
    expect(estimateN400Line([], country(), "2026-07-01")).toBeNull();
  });
});

describe("replay", () => {
  it("agrees with itself while the speed holds", () => {
    const got = replay(office(), country(), "2025-12-31")!;
    expect(got.since).toBe(11);
    expect(got.took!).toBeCloseTo(got.said, 5);
  });

  it("says when the line still hasn't cleared after USCIS slowed", () => {
    const stopped = office(Object.fromEntries(ENDS.slice(5).map((end) => [end, { decided: 30 }])));
    const got = replay(stopped, country(), "2025-12-31")!;
    expect(got.said).toBeGreaterThan(8);
    expect(got.took).toBeNull();
  });

  it("needs a year of counts before the day", () => {
    expect(replay(office(), country(), "2025-06-30")).toBeNull();
  });
});

describe("an answer whose slowest speed reaches no month", () => {
  const speed = (key: "now" | "year", half: string | null) => ({ key, perMonth: 100, from: "2025-12", to: "2026-11", quarter: half, half, most: null });
  const line = { ...estimateN400Line(office(), country(), "2026-07-16")!, speeds: [speed("year", "2027-07"), speed("now", null)] };
  const said = "At its fastest recent speed that's July 2027, and at its slowest it's more than ten years away.";

  it("says so outright, for a filing day and for a filing month", () => {
    expect(answerWords(line, "Los Angeles")).toContain(said);
    expect(filedMonthWords(line, "2026-07")).toContain(said);
  });
});

describe("movedAnswer", () => {
  it("answers each quarter's end from the counts up to that day, then from all of them", () => {
    const counts = office({ "2025-12-31": { pending: 1_000 }, "2026-09-30": { pending: 1_300 } });
    const answers = movedAnswer(counts, country(), "2025-08-16");
    expect(answers.map((a) => a.on)).toEqual(["2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30", "2026-11-30"]);
    // What a later quarter says changes nothing before it.
    const later = office({ "2026-06-30": { received: 900, decided: 30, pending: 9_000 }, "2026-09-30": { decided: 30 } });
    expect(movedAnswer(later, country(), "2025-08-16").slice(0, 3)).toEqual(movedAnswer(office(), country(), "2025-08-16").slice(0, 3));
  });

  it("leaves out a quarter's end before the filing day", () => {
    expect(movedAnswer(office(), country(), "2026-07-16").map((a) => a.on)).toEqual(["2026-09-30", "2026-11-30"]);
  });
});

describe("an office month by month", () => {
  it("meets USCIS's own waiting count at every quarter's end, and runs on through the months counted since", () => {
    // 60 more waiting by June than the cases in and out explain: moved in from another office, 20 a month.
    const moved = office({ "2026-06-30": { pending: 1_060 }, "2026-09-30": { pending: 1_060 } });
    const months = officeMonthly(moved, country());
    const by = Object.fromEntries(months.map((m) => [m.month, m]));
    expect(months[0]!.month).toBe("2025-01");
    expect(months.at(-1)!.month).toBe("2026-11");
    expect(by["2026-03"]).toMatchObject({ received: 100, decided: 100, waiting: 1_000 });
    expect([by["2026-04"]!.waiting, by["2026-05"]!.waiting, by["2026-06"]!.waiting]).toEqual([1_020, 1_040, 1_060]);
    expect(by["2026-11"]!.waiting).toBe(1_060);
  });

  it("starts after the last quarter USCIS withheld, and draws nothing when the newest year isn't printed", () => {
    expect(officeMonthly(office({ "2025-06-30": { pending: null } }), country())[0]!.month).toBe("2025-10");
    expect(officeMonthly(office({ "2026-03-31": { decided: null } }), country())).toEqual([]);
  });

  it("carries the waiting count a year ahead at each speed, never below none", () => {
    const line = estimateN400Line(office({ "2026-09-30": { decided: 150 } }), country(), "2026-07-16")!;
    const year = waitingAhead(line, "year");
    expect(year).toHaveLength(12);
    expect(year.at(-1)).toEqual({ month: "2027-11", waiting: yearAhead(line)!.waiting });
    expect(waitingAhead({ ...line, waiting: 10, arriving: 0 }, "year").at(-1)!.waiting).toBe(0);
  });
});
