import { describe, expect, it } from "vitest";

import { paceWords, placeOnLine, rangeWords, waitFigure, waitSentence, type OfficeWait } from "@/lib/officeWait";

const people = { n: 18, median: 143, p25: 111, p75: 186, open: 8, openLonger: 7, windowDays: 365 };
const posted = { months: 15.5, on: "2026-12-15", yearAgo: 8.5, everyOffice: false };
const both: OfficeWait = { people, posted };

describe("an office's wait in one answer", () => {
  it("runs from people's half to USCIS's 8 in 10, and never backwards", () => {
    expect(waitFigure(both)).toBe("4.5 to 15.5 months");
    // People here waited longer than USCIS posts: the two make no range, so USCIS's own stands alone.
    const slower = { people: { ...people, median: 600 }, posted };
    expect(waitFigure(slower)).toBe("Up to 15.5 months");
    expect(waitSentence(slower, "their green card")).toBe("USCIS decides 8 in 10 within 15.5 months.");
    expect(waitFigure({ people, posted: null })).toBe("About 4.5 months");
    expect(waitFigure({ people: null, posted: null })).toBeNull();
  });

  it("places a filing month: before people's half, past it, and past USCIS's time", () => {
    const at = (month: string) => placeOnLine(both, month, "2026-12-31")?.words;
    expect(at("2026-10")).toBe("3 months in. Fewer than half of the people who posted had theirs by now. USCIS's 8 in 10 comes around January 2028.");
    expect(at("2026-06")).toContain("Half of the people who posted had theirs by now.");
    expect(at("2025-06")).toBe("19 months in. That's longer than USCIS says 8 in 10 people wait.");
    expect(at("2027-01")).toBeUndefined();
  });

  it("says a range's unit once where both ends share it", () => {
    expect([rangeWords(71, 140), rangeWords(45, 168), rangeWords(11, 46)]).toEqual(["2.5 to 4.5 months", "45 days to 5.5 months", "11 to 46 days"]);
  });

  it("names an office's pace from how many of the others are quicker", () => {
    expect([[0, 90], [34, 90], [45, 90], [60, 90], [83, 90]].map(([q, of]) => paceWords(q!, of!).title)).toEqual([
      "One of the fastest offices", "Faster than most offices", "About as fast as the others", "Slower than most offices", "One of the slowest offices",
    ]);
  });
});
