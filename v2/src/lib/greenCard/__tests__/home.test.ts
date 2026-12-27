import { describe, expect, it } from "vitest";

import { channelWords, compareLine, monthWindow, nextLine, openingLine, windowFromToday } from "@/lib/greenCard/home";

describe("the green card home's sentences", () => {
  it("opens with the step and how long the person has been at it", () => {
    expect(openingLine({ stepName: "the I-485", days: 214 })).toBe("You're at the I-485, 214 days in.");
    expect(openingLine({ stepName: "the I-485", days: 1 })).toBe("You're at the I-485, since today.");
    expect(openingLine({ stepName: "the I-140", days: null })).toBe("You're at the I-140.");
    expect(openingLine({ stepName: "DOL's PERM review", days: 1520 })).toBe("You're at DOL's PERM review, 1,520 days in.");
  });

  it("names the step a denial stopped the case at, and says nothing when no step is known", () => {
    expect(openingLine({ stepName: "the I-140", days: null, stopped: true })).toBe("Your case stopped at the I-140.");
    expect(openingLine({ stepName: null, days: null })).toBeNull();
  });

  it("says a sample's road is the sample case's, never the person's", () => {
    expect(openingLine({ stepName: "recruitment", days: 40 }, { sample: true })).toBe("The sample case is at recruitment, 40 days in.");
    expect(openingLine({ stepName: "recruitment", days: 1 }, { sample: true })).toBe("The sample case is at recruitment, since today.");
    expect(openingLine({ stepName: "recruitment", days: null }, { sample: true })).toBe("The sample case is at recruitment.");
    expect(openingLine({ stepName: "the I-140", days: 3 }, { sample: false })).toBe("You're at the I-140, 3 days in.");
  });

  it("gives the next step its window when there is one", () => {
    expect(nextLine({ label: "Your interview or approval", window: "February to May 2027" })).toBe(
      "Next: your interview or approval, likely February to May 2027.",
    );
    expect(nextLine({ label: "DOL's decision on your PERM", window: "mid-December to late January" })).toBe(
      "Next: DOL's decision on your PERM, likely mid-December to late January.",
    );
    expect(nextLine({ label: "I-140 filed by your employer", window: null })).toBe("Next: I-140 filed by your employer.");
    expect(nextLine({ label: "the visa bulletin reaching your date", window: null })).toBe(
      "Next: the visa bulletin reaching your date.",
    );
    expect(nextLine(undefined)).toBeNull();
  });

  it("names the channels an alert reaches the person by", () => {
    expect(channelWords({ email: true, phone: false, telegram: false })).toBe("By email");
    expect(channelWords({ email: true, phone: true, telegram: false })).toBe("By email and phone");
    expect(channelWords({ email: true, phone: true, telegram: true })).toBe("By email, phone and Telegram");
    expect(channelWords({ email: false, phone: false, telegram: false })).toBe("Off");
  });
});

describe("a window and a number's own days, in words", () => {
  it("names a window by its months, once when they're the same and the year once when it's shared", () => {
    expect(monthWindow("2027-01-13", "2027-03-14")).toBe("January to March 2027");
    expect(monthWindow("2026-12-01", "2027-04-03")).toBe("December 2026 to April 2027");
    expect(monthWindow("2028-12-10", "2028-12-10")).toBe("December 2028");
    expect(monthWindow("2027-03", "2027-06")).toBe("March to June 2027");
  });

  it("sets a number's days against a span most cases fall in: short of it, within it or past it", () => {
    const usual = { kind: "range" as const, low: 430, high: 520, of: "that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited" };
    expect(compareLine({ days: [328, 328], decided: false }, usual)).toBe(
      "328 days in, short of the 430 to 520 days that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited.",
    );
    expect(compareLine({ days: [450, 450], decided: false }, usual)).toMatch(/^450 days in, within the 430 to 520 days/);
    expect(compareLine({ days: [1210, 1210], decided: false }, usual)).toMatch(/^1,210 days in, past the 430 to 520 days/);
    expect(compareLine({ days: [353, 353], decided: true }, usual)).toMatch(/^Decided in 353 days, quicker than the 430 to 520 days/);
    expect(compareLine({ days: [600, 600], decided: true }, usual)).toMatch(/^Decided in 600 days, longer than the 430 to 520 days/);
  });

  it("sets a number's days against a time most cases are decided within: inside it or past it", () => {
    const usual = {
      kind: "within" as const,
      limitDays: 304,
      text: "6 to 10 months",
      of: "within which USCIS decides 8 in 10 employment-based I-485s (its posted time, Nov 20, 2026)",
    };
    expect(compareLine({ days: [191, 191], decided: false }, usual)).toBe(
      "191 days in, inside the 6 to 10 months within which USCIS decides 8 in 10 employment-based I-485s (its posted time, Nov 20, 2026).",
    );
    expect(compareLine({ days: [280, 282], decided: false }, usual)).toMatch(/^280 to 282 days in, inside the 6 to 10 months/);
    expect(compareLine({ days: [400, 400], decided: false }, usual)).toMatch(/^400 days in, past the 6 to 10 months/);
    expect(compareLine({ days: [1, 1], decided: false }, usual)).toMatch(/^1 day in, inside/);
  });
});

describe("a window said from today", () => {
  it("reads a window that has started by its end: the end of this month, or the month it ends", () => {
    expect(windowFromToday("2026-11-02", "2026-12-20", "2026-12-15")).toBe("by the end of December 2026");
    expect(windowFromToday("2026-11", "2027-02", "2026-12-15")).toBe("by February 2027");
  });

  it("keeps a window that hasn't started, and one month alone, as its months", () => {
    expect(windowFromToday("2027-01-13", "2027-03-14", "2026-12-15")).toBe("January to March 2027");
    expect(windowFromToday("2026-12-01", "2026-12-30", "2026-12-15")).toBe("December 2026");
  });

  it("starts the window on its first day, not before", () => {
    expect(windowFromToday("2026-12-16", "2027-01-20", "2026-12-15")).toBe("December 2026 to January 2027");
    expect(windowFromToday("2026-12-15", "2027-01-20", "2026-12-15")).toBe("by January 2027");
  });
});
