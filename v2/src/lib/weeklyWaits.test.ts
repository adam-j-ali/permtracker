import { describe, expect, it } from "vitest";

import { movedWords, newestWithheld, quarterSentence, soonSentence, waitMoved, waitSentence, waitsOf, waitWords, weekBeforeSentence, weekWait, type WaitWeek, type WeeklyWaitsDoc } from "./weeklyWaits";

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
    expect(waitSentence(w, got.week)).toBe("I-140s approved in the week of December 14, 2026 had waited a median of 46 days since USCIS received them.");
    expect(weekBeforeSentence(w, got)).toBe("The week before, it was 50 days.");
    expect(got.yearBefore?.[0]).toBe("2025-12-15");
    expect(soonSentence(w, got.week)).toBe("43% were approved within 21 days.");
    expect(quarterSentence(w)).toBe("For quarter 4 of fiscal year 2026, our median is 1.3 months and USCIS's own is 3.3. USCIS's covers denials too.");
  });

  it("answers for a past week, and for the newest when the address names one that isn't held", () => {
    expect(weekWait(w, "2025-12-15").week[2]).toBe(133);
    expect(weekWait(w, "2026-06-01").week[0]).toBe("2026-12-14");
    expect(weekWait(w, "2025-12-15").before).toBeNull();
  });

  it("calls it a change only when the ranges don't meet and the received days can't explain it", () => {
    const week = (mid: number, low: number, high: number): WaitWeek => ["2026-12-14", 500, mid, low, high, 0];
    expect(waitMoved(w, week(46, 41, 50), week(50, 43, 55))).toBe("same");
    expect(waitMoved(w, week(46, 41, 50), week(133, 115, 149))).toBe("shorter");
    expect(waitMoved(w, week(80, 75, 85), week(50, 43, 55))).toBe("longer");
    expect(waitMoved({ dated_within: 2 }, week(217, 217, 218), week(213, 212, 214))).toBe("same");
    expect(waitMoved({ dated_within: 13 }, week(909, 907, 909), week(901, 901, 902))).toBe("same");
    expect(movedWords(w, week(46, 41, 50), week(50, 43, 55), "the week before")).toBe("About the same as the week before");
  });

  it("says a loosely dated form in months, and says when its newest week had too few", () => {
    const waiver = waitsOf(DOC, "I-601A")!;
    expect(waitWords(waiver, 901)).toBe("about 29.6 months");
    expect(newestWithheld(waiver)).toBe("We counted fewer than 100 I-601A approvals in the week of December 14, 2026, too few for a median.");
    expect(newestWithheld(w)).toBeNull();
  });

  it("has nothing for a form that isn't shown, or before the first load", () => {
    expect(waitsOf(DOC, "I-485")).toBeNull();
    expect(waitsOf(null, "I-140")).toBeNull();
  });
});
