import { describe, expect, it } from "vitest";

import { calculateH1bMaxOut } from "@convex/lib/perm";
import { sixYearEnd } from "@convex/lib/perm/calculators/h1b";
import { readLookupAnswer } from "@convex/lib/telegramLookup";
import { h1bAnswer, h1bAsked, h1bSixYear } from "@/lib/h1bSixYear";

const TODAY = "2026-12-23";

describe("the six-year limit from a person's dates", () => {
  it("is the calculator's own answer", () => {
    const a = h1bSixYear({ start: "2021-02-01", daysOutside: 45, permFiled: "2026-01-10" }, TODAY);
    expect(a.ok && a.r).toEqual(calculateH1bMaxOut({ h1bStart: "2021-02-01", daysOutside: 45, permFiled: "2026-01-10" }, TODAY));
    // Six years from Feb 1 2021 is Jan 31 2027, and 45 days later is Mar 17 2027.
    expect(a.ok && a.r.maxOutDate).toBe("2027-03-17");
    expect(a.ok && a.r.permFileBy).toBe("2026-03-17");
  });

  it("ends on the day a saved H-1B case shows, whatever day status began", () => {
    for (let t = Date.UTC(2019, 0, 1); t < Date.UTC(2025, 0, 1); t += 86_400_000) {
      const start = new Date(t).toISOString().slice(0, 10);
      const a = h1bSixYear({ start, daysOutside: 7 }, TODAY);
      expect(a.ok && a.r.maxOutDate, start).toBe(sixYearEnd({ firstStatusDay: start, recapturedDays: 7 }));
    }
  });

  it("refuses a day that isn't one and a count of days that can't be, never guessing", () => {
    for (const bad of [
      { start: "2021-02-30" },
      { start: "0021-02-01" },
      { start: "02/01/2021" },
      { start: "2021-02-01", permFiled: "2026-13-01" },
      { start: "2021-02-01", daysOutside: -1 },
      { start: "2021-02-01", daysOutside: 4.5 },
      { start: "2021-02-01", daysOutside: Number.NaN },
      { start: "2021-02-01", daysOutside: 2201 },
    ]) expect(h1bSixYear(bad, TODAY).ok, JSON.stringify(bad)).toBe(false);
  });

  it("says the doubt beside the answer", () => {
    const warned = (ask: Parameters<typeof h1bSixYear>[0]) => {
      const a = h1bSixYear(ask, TODAY);
      return a.ok ? a.warnings.join(" ") : a.error;
    };
    expect(warned({ start: "2027-10-01" })).toContain("in the future");
    expect(warned({ start: "2024-10-01", permFiled: "2023-10-01" })).toContain("before H-1B status began");
    expect(warned({ start: "2021-02-01" })).toContain("The last day to file a PERM under the 365-day rule was January 31, 2026");
    expect(warned({ start: "2024-10-01" })).toBe("");
  });
});

describe("/h1b in the chat", () => {
  it("reads the start, the days abroad and the PERM's day, as people type them", () => {
    const all = { start: "2021-02-01", daysOutside: 45, permFiled: "2026-01-10" };
    for (const said of ["2021-02-01 45 2026-01-10", "2/1/2021, 45 days, 1/10/2026", "Feb 1, 2021 45 January 10 2026", "2021-02-01 2026-01-10 45"]) expect(h1bAsked(said), said).toEqual(all);
    expect(h1bAsked("2021-02-01")).toEqual({ start: "2021-02-01" });
  });

  it("asks again when any part can't be read, rather than answer from the rest", () => {
    for (const said of ["45", "2021-02-30", "2021-02-01 2026-02-30", "2021-02-01 soon", "2021-02-01 10 20", "2021-02-01 2022-02-01 2023-02-01", "2/1/21"]) {
      expect(h1bAsked(said), said).toBeNull();
      expect(h1bAnswer(said, TODAY).lines[0], said).toMatch(/^Send your first day in H-1B status/);
    }
  });

  it("answers with both dates and the PERM's verdict, in a shape the bot accepts", () => {
    const a = h1bAnswer("2023-03-01 10 2028-06-01", TODAY);
    expect(a.lines[0]).toBe("Status that began March 1, 2023 reaches six years on March 10, 2029, with 10 days abroad added back.");
    expect(a.lines[1]).toBe("File the PERM by March 10, 2028, 443 days from today, to keep one-year extensions open past that.");
    expect(a.lines[2]).toBe("A PERM filed June 1, 2028: short by 83 days.");
    expect(readLookupAnswer({ answer: a })).toEqual(a);
    // Once the last day has passed the answer says it was, and never tells anyone to file by it.
    const late = h1bAnswer("2021-02-01 2026-01-10", TODAY);
    expect(late.lines.join(" ")).toContain("meets the 365-day rule");
    expect(late.lines.join(" ")).toContain("was January 31, 2026");
    expect(late.lines.join(" ")).not.toContain("File the PERM by");
    expect(readLookupAnswer({ answer: late })).toEqual(late);
  });
});
