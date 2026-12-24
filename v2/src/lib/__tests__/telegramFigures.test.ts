import { describe, expect, it } from "vitest";

import { newestChartSentence } from "@convex/lib/bulletinChartWords";
import { lookUpWages, premiumAnswer, premiumAsked, wagesAsked, type WageArea } from "@/lib/telegramFigures";

const AREAS: WageArea[] = [
  { area: "12420", name: "Austin-Round Rock-San Marcos, TX", states: ["Texas", "TX"] },
  { area: "19100", name: "Dallas-Fort Worth-Arlington, TX", states: ["Texas", "TX"] },
  { area: "41940", name: "San Jose-Sunnyvale-Santa Clara, CA", states: ["California", "CA"] },
  { area: "38900", name: "Portland-Vancouver-Hillsboro, OR-WA", states: ["Oregon", "OR", "Washington", "WA"] },
  { area: "38860", name: "Portland-South Portland, ME", states: ["Maine", "ME"] },
];
const read = {
  seriesYear: 2026,
  areas: async () => AREAS,
  job: async (t: string) => (/developer/.test(t) ? { soc: "15-1252", title: "Software Developers" } : null),
  levels: async (_soc: string, area: string) =>
    area === "19100" ? null : (["I", "II", "III", "IV"] as const).map((level, i) => ({ level, hourly: 40 + i * 10, yearly: 83200 + i * 20800 })),
};

describe("/wages", () => {
  it("splits the job from the place at the last 'in'", () => {
    expect(wagesAsked("specialist in training in Austin")).toEqual({ job: "specialist in training", place: "Austin" });
    expect(wagesAsked("developer")).toBeNull();
  });
  it("answers one city's area with DOL's four levels", async () => {
    const a = await lookUpWages("software developer in Round Rock", read);
    expect(a).toMatchObject({ found: true, title: "Software Developers (15-1252) in Austin-Round Rock-San Marcos, TX" });
    expect(a.found && a.lines[0]).toBe("Level I: $83,200 a year, $40.00 an hour");
  });
  it("offers the areas a name or a state could be, never picks one", async () => {
    for (const place of ["Portland", "Texas"]) {
      const a = await lookUpWages(`developer in ${place}`, read);
      expect(a, place).toMatchObject({ found: false, why: "several" });
      expect(!a.found && a.choices).toHaveLength(2);
    }
  });
  it("says when DOL has no levels or no code matches", async () => {
    const none = await lookUpWages("developer in Dallas", read);
    expect(none.found && none.lines[0]).toContain("no four levels");
    const noJob = await lookUpWages("zzz in Austin", read);
    expect(noJob.found && noJob.lines[0]).toContain("No job code matches");
  });
});

describe("/premium", () => {
  it("reads a form, a status name and a day", () => {
    expect(premiumAsked("i140").rows.map((r) => r.days)).toEqual([15, 45]);
    expect(premiumAsked("NIW").rows.map((r) => r.days)).toEqual([45]);
    expect(premiumAsked("H-1B 2026-12-01")).toMatchObject({ day: "2026-12-01", badDay: false });
    expect(premiumAsked("I-485").rows).toEqual([]);
    expect(premiumAsked("H-2A").rows).toEqual([]);
  });
  it("counts business days from the day given, leaving out holidays", () => {
    // Dec 1 2026 plus 15 business days: Dec 22, before Christmas.
    expect(premiumAnswer("H-1B 2026-12-01", null).lines[0]).toContain("begun December 1, 2026 ends December 22, 2026");
    // Dec 15 plus 15: Dec 24 (closed by Executive Order 14444), Christmas and New Year's Day don't count.
    expect(premiumAnswer("H-1B 2026-12-15", null).lines[0]).toContain("ends January 8, 2027");
  });
  it("refuses a day that isn't one", () => {
    expect(premiumAnswer("I-140 2026-02-30", null).lines.join(" ")).toContain("isn't a day on the calendar");
  });
});

describe("the chart beside a bulletin line just followed", () => {
  it("names the newest month USCIS has chosen for that kind of line, and nothing when its notice wasn't read", () => {
    const months = [
      { month: "2027-01", employment: null, family: "Dates for Filing" as const },
      { month: "2026-12", employment: "Final Action Dates" as const, family: "Dates for Filing" as const },
    ];
    expect(newestChartSentence(months, "EB2")).toBe("For December 2026, USCIS accepts the final-action chart for employment I-485 filings.");
    expect(newestChartSentence(months, "F2A")).toBe("For January 2027, USCIS accepts the dates-for-filing chart for family I-485 filings.");
    expect(newestChartSentence(null, "EB2")).toBeNull();
  });
});
