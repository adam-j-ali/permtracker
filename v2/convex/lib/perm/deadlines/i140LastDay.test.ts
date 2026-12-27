import { describe, expect, it } from "vitest";
import { i140LastDayNote } from "./i140LastDay";

describe("i140LastDayNote", () => {
  it("says nothing of a business day", () => {
    expect(i140LastDayNote("2026-12-23", 5)).toBeNull();
  });

  it("names the next business day for a paper filing, and no extra day online", () => {
    expect(i140LastDayNote("2026-12-26", 3)).toBe(
      "That isn't a business day. USCIS takes a paper filing it receives by the end of Monday, December 28, 2026, but gives an online one no extra day.",
    );
    // A Saturday before Memorial Day runs to the Tuesday.
    expect(i140LastDayNote("2027-05-29", 3)).toContain("Tuesday, June 1, 2027");
  });

  it("still says it on the weekend after the last day, through the extra day itself, and never later", () => {
    expect(i140LastDayNote("2026-12-26", -1)).toMatch(/^December 26, 2026 wasn't a business day\./);
    expect(i140LastDayNote("2026-12-26", -2)).toContain("Monday, December 28, 2026");
    expect(i140LastDayNote("2026-12-26", -3)).toBeNull();
  });
});
