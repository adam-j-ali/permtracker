import { describe, expect, it } from "vitest";

import { addCheck, historyOf, oldestKept, outcomeOf, type DayRow } from "../uptime";

/** Noon Eastern on Jan 5 2027, and checks every 5 minutes from there. */
const NOON = Date.parse("2027-01-05T17:00:00Z");
const at = (n: number) => NOON + n * 5 * 60_000;
const run = (answers: readonly (boolean | null)[]) =>
  answers.reduce<DayRow | null>((row, ok, n) => (ok === null ? row : addCheck(row, at(n), ok)), null)!;

describe("the day a check belongs to", () => {
  it("is the Eastern day, so 11 PM Eastern isn't already tomorrow", () => {
    expect(addCheck(null, Date.parse("2027-01-06T04:00:00Z"), true).day).toBe("2027-01-05");
    const next = addCheck(run([false]), Date.parse("2027-01-06T05:00:00Z"), false);
    expect(next).toMatchObject({ day: "2027-01-06", checks: 1, longestFailMinutes: 5 });
  });
});

describe("the longest failed stretch", () => {
  it("counts failures in a row and keeps the longest", () => {
    expect(run([false, false, false, true, false])).toMatchObject({ checks: 5, answered: 1, longestFailMinutes: 15 });
  });

  it("doesn't join two failures across a check that wasn't made", () => {
    expect(run([false, null, false]).longestFailMinutes).toBe(5);
  });
});

describe("what a check that didn't run counts as", () => {
  it("leaves a challenged check out, and counts a failure over a challenge", () => {
    expect(outcomeOf(["answered", "challenged"])).toBe("unchecked");
    expect(outcomeOf(["failed", "challenged"])).toBe("failed");
    expect(outcomeOf(["answered", "answered"])).toBe("answered");
  });

  const row = (day: string, checks: number, answered = checks) => ({ day, checks, answered, longestFailMinutes: 0 });

  it("shows a missing day, or one mostly unchecked, as not checked, never as answered", () => {
    const h = historyOf([row("2027-01-01", 100), row("2027-01-02", 288), row("2027-01-04", 40), row("2027-01-05", 288, 287)], "2027-01-06")!;
    expect(h.days.map((d) => [d.day, d.state])).toEqual([
      ["2027-01-02", "answered"],
      ["2027-01-03", "unchecked"],
      ["2027-01-04", "unchecked"],
      ["2027-01-05", "missed"],
    ]);
    expect(h).toMatchObject({ since: "2027-01-02", checks: 616, answered: 615, percent: null });
  });

  it("shows nothing before a full day exists, and no percentage under 30 days", () => {
    expect(historyOf([], "2027-01-06")).toBeNull();
    expect(historyOf([row("2027-01-05", 100)], "2027-01-06")).toBeNull();
    const month = (n: number) => Array.from({ length: n }, (_, i) => row(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), 288, 287));
    expect(historyOf(month(30), "2027-01-31")!.percent).toBeNull();
    expect(historyOf(month(31), "2027-02-01")!.percent).toBe(99.65);
  });

  it("keeps 400 days", () => {
    expect(oldestKept("2027-02-05")).toBe("2026-01-02");
  });
});
