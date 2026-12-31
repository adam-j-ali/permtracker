import { describe, expect, it } from "vitest";

import { movedWords, newestWithheld, premiumSplit, quarterSentence, soonSentence, waitMoved, waitSentence, waitsOf, waitWithMargin, waitWords, weekBeforeSentence, weekWait, type WaitWeek, type WeeklyWaitsDoc } from "./weeklyWaits";

const DOC: WeeklyWaitsDoc = {
  as_of: "2026-12-24",
  min_week: 100,
  soon_days: 21,
  forms: {
    "I-140": {
      from: "2025-12-15",
      newest: "2026-12-14",
      dated_within: 1,
      quarters: [[2026, 4, 42_814, 43_183, 1.3, 3.3]],
      weeks: [
        ["2025-12-15", 3_875, 133, 115, 149, 0.31],
        ["2026-12-07", 3_811, 50, 43, 55, 0.42],
        ["2026-12-14", 3_688, 46, 41, 50, 0.43],
      ],
    },
    "I-601A": { from: "2026-12-07", newest: "2026-12-14", dated_within: 13, quarters: [], weeks: [["2026-12-07", 220, 901, 901, 902, 0]] },
  },
};
const w = waitsOf(DOC, "I-140")!;

describe("how long a week's approvals had waited", () => {
  it("says the newest week, the week before and the same week a year earlier", () => {
    const got = weekWait(w, null);
    expect(waitSentence(w, got.week)).toBe("I-140s approved in the week of December 14, 2026 had typically waited 46 days, give or take 5, since USCIS received them.");
    expect(weekBeforeSentence(w, got)).toBe("The week before, it was 50 days, give or take 7.");
    expect(got.yearBefore?.[0]).toBe("2025-12-15");
    expect(soonSentence(w, got.week)).toBe("43% were approved within 21 days.");
    expect(quarterSentence(w)).toBe("For quarter 4 of fiscal year 2026, our typical time is 1.3 months and USCIS's own is 3.3. USCIS's covers denials too.");
  });

  it("answers for a past week, and for the newest when the address names one that isn't held", () => {
    expect(weekWait(w, "2025-12-15").week[2]).toBe(133);
    expect(weekWait(w, "2026-06-01").week[0]).toBe("2026-12-14");
    expect(weekWait(w, "2025-12-15").before).toBeNull();
  });

  it("puts USCIS's own premium split beside the I-140 only", () => {
    const got = premiumSplit("I-140")!;
    expect(`${got.said} ${got.link} ${got.then}`).toContain('for fiscal year 2026, a typical 1 month for "Premium filed" and 3.6 months for "non Premium filed"');
    expect(premiumSplit("I-360")).toBeNull();
  });

  it("calls it a change only when the printed intervals don't meet", () => {
    const week = (mid: number, low: number, high: number): WaitWeek => ["2026-12-14", 500, mid, low, high, 0];
    expect(waitMoved(w, week(46, 41, 50), week(50, 43, 55))).toBe("same");
    expect(waitMoved(w, week(46, 41, 50), week(133, 115, 149))).toBe("shorter");
    expect(waitMoved(w, week(80, 75, 85), week(50, 43, 55))).toBe("longer");
    // 80 give or take 9 and 70 give or take 2 meet, though the ranges behind them don't.
    expect(waitMoved(w, week(80, 74, 89), week(70, 68, 72))).toBe("same");
    expect(waitWithMargin(w, week(80, 74, 89))).toBe("80 days, give or take 9");
    // A lopsided range is printed whole and compared whole.
    expect(waitWithMargin(w, week(94, 84, 182))).toBe("94 days, in a range of 84 to 182");
    expect(waitMoved(w, week(170, 167, 174), week(94, 84, 182))).toBe("same");
    expect(waitMoved(w, week(94, 84, 182), week(60, 58, 63))).toBe("longer");
    expect(waitMoved({ dated_within: 2 }, week(217, 217, 218), week(213, 212, 214))).toBe("same");
    expect(waitMoved({ dated_within: 13 }, week(909, 907, 909), week(901, 901, 902))).toBe("same");
    expect(movedWords(w, week(46, 41, 50), week(50, 43, 55), "the week before")).toBe("About the same as the week before");
  });

  it("says a loosely dated form in months, and says when its newest week had too few", () => {
    const waiver = waitsOf(DOC, "I-601A")!;
    expect(waitWords(waiver, 901)).toBe("about 29.6 months");
    expect(waitSentence(waiver, waiver.weeks[0]!)).toContain("had typically waited about 29.6 months, give or take 0.4, since");
    expect(newestWithheld(waiver)).toBe("We counted fewer than 100 I-601A approvals in the week of December 14, 2026, too few for a typical wait.");
    expect(newestWithheld(w)).toBeNull();
  });

  it("has nothing for a form that isn't shown, or before the first load", () => {
    expect(waitsOf(DOC, "I-485")).toBeNull();
    expect(waitsOf(null, "I-140")).toBeNull();
  });
});
