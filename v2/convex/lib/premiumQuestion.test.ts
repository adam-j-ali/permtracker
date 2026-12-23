import { describe, expect, it } from "vitest";
import { I140_PREMIUM_BUSINESS_DAYS, PREMIUM_BUSINESS_DAYS, premiumDeadline } from "./perm/calculators/premiumClock";
import { longDate } from "./months";
import { dayNamed } from "./premiumQuestion";
import { questionFor } from "./questions";

const NOW = new Date("2026-12-23T15:00:00Z");
const ask = (line: string) => questionFor(line, NOW);

describe("a premium deadline from a received day and a form", () => {
  it.each([
    ["when is my premium deadline, I-140 received Dec 1", "2026-12-01", PREMIUM_BUSINESS_DAYS["I-140"]],
    ["premium i140 eb3 received 12/1/2026 when will they decide", "2026-12-01", PREMIUM_BUSINESS_DAYS["I-140"]],
    ["NIW premium received 2026-11-02 deadline?", "2026-11-02", I140_PREMIUM_BUSINESS_DAYS.e13OrNiw],
    ["eb-1c i-140 premium 2 november 2026 last day", "2026-11-02", I140_PREMIUM_BUSINESS_DAYS.e13OrNiw],
    ["h-1b premium processing received December 10th how long", "2026-12-10", PREMIUM_BUSINESS_DAYS["I-129"]],
    ["opt premium started nov 30 when is it due", "2026-11-30", PREMIUM_BUSINESS_DAYS["I-765"]],
  ])("%s", (line, from, days) => {
    const q = ask(line);
    expect(q?.id).toBe("premium-deadline");
    expect(q?.says?.short).toContain(`by ${longDate(premiumDeadline(from, days))}`);
    expect(q?.says?.full).toContain(`${days} business days after ${longDate(from)}`);
  });

  it("gives the 45-day date beside the 15-day one when an I-140's class isn't said, and only one when it is", () => {
    const later = longDate(premiumDeadline("2026-12-01", I140_PREMIUM_BUSINESS_DAYS.e13OrNiw))!;
    expect(ask("premium deadline i-140 received dec 1")?.says?.full).toContain(later);
    expect(ask("premium deadline eb-3 i-140 received dec 1")?.says?.full).not.toContain(later);
    // E21 is a PERM-based EB-2 as well as the waiver, so both days are given.
    const e21 = ask("premium deadline e21 received dec 1")?.says?.full;
    expect(e21).toContain(longDate(premiumDeadline("2026-12-01", PREMIUM_BUSINESS_DAYS["I-140"])));
    expect(e21).toContain(later);
  });

  it.each([
    "when is my premium deadline",
    "premium deadline received dec 1", // no form
    "premium deadline i-140 received dec 1 or dec 3", // two days
    "premium deadline h-1b and i-140 received dec 1", // two forms
    "premium i-140 received dec 1, rfe answered, new deadline", // the clock moved
    "premium deadline i-140 received feb 30",
  ])("works out no date: %s", (line) => {
    expect(ask(line)?.says).toBeUndefined();
    expect(ask(line)?.id).toMatch(/^premium-/);
  });

  it("reads a day with no year as the newest that has come", () => {
    expect(dayNamed("received dec 28", "2026-12-23")).toBe("2025-12-28");
    expect(dayNamed("received 12/23", "2026-12-23")).toBe("2026-12-23");
    expect(dayNamed("filed in december 2026", "2026-12-23")).toBeNull();
    expect(dayNamed("received 12/1/26", "2026-12-23")).toBeNull();
  });
});
