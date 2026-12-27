import { describe, expect, it } from "vitest";

import { premiumSpeed, premiumSpeedHow, premiumSpeedLimits, premiumSpeedMove, premiumSpeedTitle, premiumSpeedWeek, premiumUsualFor, type PremiumSpeedDoc } from "@/lib/premiumSpeed";
import { premiumDeadline, premiumUsualDays } from "@/lib/perm";

/** Approvals by business day, from {day: count}. */
const by = (days: Record<number, number>) => Array.from({ length: 17 }, (_, d) => days[d] ?? 0);
const doc = (weeks: PremiumSpeedDoc["weeks"]): PremiumSpeedDoc => ({
  as_of: "2026-12-20", through: "2026-12-20", cap: 16, min_week: 100, weeks, dated: [763, 2468], undated: 5, rule: [778, 530, 220],
});
const LAST: PremiumSpeedDoc["weeks"][number] = ["2026-12-14", by({ 5: 100, 9: 200, 11: 400, 13: 200, 15: 100 })];

describe("premiumSpeed", () => {
  it("is null before the first load and with no week to show", () => {
    expect(premiumSpeed(null)).toBeNull();
    expect(premiumSpeed(doc([]))).toBeNull();
  });

  it("names the middle half, over half of the cases, and starts its bars at the first day with one", () => {
    const v = premiumSpeed(doc([LAST]))!;
    expect(premiumSpeedTitle(v)).toBe("Most premium I-140s are approved in 9 to 13 business days");
    expect(v.days[0]).toEqual({ day: 5, n: 100, usual: false });
    expect(v.days.at(-1)!.day).toBe(16);
    const usual = v.days.filter((d) => d.usual).reduce((n, d) => n + d.n, 0);
    expect(usual * 2).toBeGreaterThan(v.n);
  });

  it("reads the newest four weeks together", () => {
    const old: PremiumSpeedDoc["weeks"][number] = ["2026-11-16", by({ 3: 5000 })];
    const v = premiumSpeed(doc([old, ["2026-11-23", LAST[1]], ["2026-11-30", LAST[1]], ["2026-12-07", LAST[1]], LAST]))!;
    expect([v.n, v.from, v.to]).toEqual([4000, "2026-11-23", "2026-12-20"]);
    expect(v.weeks).toHaveLength(5);
  });

  it("says plainly that USCIS never labels premium, and what the count leaves out", () => {
    expect(premiumSpeedHow(premiumSpeed(doc([LAST]))!)).toContain("USCIS never says which cases are premium");
    const limits = premiumSpeedLimits(doc([LAST])).join(" ");
    expect(limits).toContain("15-business-day kind");
    expect(limits).toContain("Checked on 778 cases that show their own day, that gave the same business day for 530 and was one day off for 220.");
  });

  it("calls a move faster or slower only past both weeks' margins, and only from the week right before", () => {
    const week = (monday: string, days: Record<number, number>): PremiumSpeedDoc["weeks"][number] => [monday, by(days)];
    const move = (...weeks: PremiumSpeedDoc["weeks"]) => premiumSpeedMove(premiumSpeed(doc(weeks))!);
    expect(move(week("2026-12-07", { 12: 500 }), week("2026-12-14", { 11: 500 }))).toEqual({ text: "1 business day faster than the week before", dir: "down", tone: "good" });
    expect(move(week("2026-12-07", { 9: 500 }), week("2026-12-14", { 11: 500 }))).toEqual({ text: "2 business days slower than the week before", dir: "up", tone: "bad" });
    // Half the cases sit either side of the line: the medians differ by a day and their ranges meet.
    expect(move(week("2026-12-07", { 11: 249, 12: 251 }), week("2026-12-14", { 11: 251, 12: 249 }))!.dir).toBe("level");
    expect(move(week("2026-11-30", { 12: 500 }), week("2026-12-14", { 11: 500 }))).toBeNull();
    expect(move(LAST)).toBeNull();
    expect(premiumSpeedWeek(premiumSpeed(doc([LAST]))!)).toBe("In the week of December 14, 2026, half were approved within 11 business days.");
  });
});

describe("premiumUsualFor", () => {
  const facts = { caseBasis: "employment", ebCategory: "EB-2", i140FilingDate: "2026-11-16", i140PremiumProcessing: true } as Parameters<typeof premiumUsualFor>[0];
  const usual = [9, 13] as const;

  it("names the days by the clock's own business days, Thanksgiving left out", () => {
    expect([premiumDeadline("2026-11-16", 9), premiumDeadline("2026-11-16", 13)]).toEqual(["2026-11-30", "2026-12-04"]);
    expect(premiumUsualFor(facts, usual, "2026-11-20")).toBe(
      "Most premium I-140s are approved in 9 to 13 business days. For this one, that's between November 30, 2026 and December 4, 2026.",
    );
  });

  it("counts from the receipt date when the case has one, and when the I-907 came with the petition", () => {
    const received = { ...facts, i140FilingDate: "2026-11-12", i140ReceiptDate: "2026-11-16" };
    expect(premiumUsualFor(received, usual, "2026-11-20")).toContain("between November 30, 2026 and December 4, 2026");
    expect(premiumUsualFor({ ...received, i140I907ReceivedDate: "2026-11-16" }, usual, "2026-11-20")).toContain("between November 30, 2026 and December 4, 2026");
  });

  it("says nothing where the count doesn't speak for the case", () => {
    expect(premiumUsualFor(facts, null, "2026-11-20")).toBeNull();
    expect(premiumUsualFor(facts, usual, "2026-12-05")).toBeNull(); // the usual days have passed
    expect(premiumUsualDays(facts, usual, "2026-12-05")).toEqual(["2026-11-30", "2026-12-04"]); // but they still say how near it is
    expect(premiumUsualFor({ ...facts, ebCategory: "EB-2-NIW" }, usual, "2026-11-20")).toBeNull(); // 45 business days
    expect(premiumUsualFor({ ...facts, ebCategory: "EB-1C" }, usual, "2026-11-20")).toBeNull();
    expect(premiumUsualFor({ ...facts, i140I907ReceivedDate: "2026-11-18" }, usual, "2026-11-20")).toBeNull(); // moved to premium later
    expect(premiumUsualFor({ ...facts, i140ApprovalDate: "2026-11-19" }, usual, "2026-11-20")).toBeNull();
    const asked = [{ id: "a", title: "", receivedDate: "2026-11-18", responseDueDate: "2027-02-10", createdAt: 0 }];
    expect(premiumUsualFor({ ...facts, rfeEntries: asked } as typeof facts, usual, "2026-11-20")).toBeNull();
    expect(premiumUsualFor({ ...facts, i140PremiumProcessing: false } as typeof facts, usual, "2026-11-20")).toBeNull();
  });
});
