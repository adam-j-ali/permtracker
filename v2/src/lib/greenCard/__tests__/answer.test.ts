import { describe, expect, it } from "vitest";

import { stepAnswer } from "../answer";

const today = "2026-12-26";
const perm = { id: "perm", name: "PERM" } as const;
const i485 = { id: "i485", name: "I-485" } as const;
const win = (from: string, to: string, likely: string | null = null) => ({ started: "2026-06-15", from, to, likely, today });

describe("stepAnswer", () => {
  it("prints the likeliest day large, and the range under it", () => {
    expect(stepAnswer({ nowLine: "Likely decided around ...", nowWindow: win("2027-01-05", "2027-01-18", "2027-01-13") }, perm)).toEqual({
      label: "PERM decision, likely around",
      figure: "Jan 13, 2027",
      note: "Between Jan 5 and Jan 18, 2027",
      asks: false,
    });
  });

  it("keeps both years when the range crosses one", () => {
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-29", "2027-01-18", "2027-01-08") }, perm)?.note).toBe("Between Dec 29, 2026 and Jan 18, 2027");
  });

  it("never prints a day that's here or behind as one ahead", () => {
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-20", "2027-01-18", "2026-12-24") }, perm)).toMatchObject({ figure: "Any day now", note: "Likely by Jan 18, 2027" });
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-20", "2027-01-18", "2027-01-02") }, perm)).toMatchObject({ figure: "Jan 2, 2027", note: "By Jan 18, 2027 at the latest" });
    expect(stepAnswer({ nowLine: "A decision was likely by Nov 8, 2026. That day has passed.", nowWindow: win("2026-07-09", "2026-11-08") }, i485)).toMatchObject({
      figure: "Taking longer than most",
      note: "A decision was likely by Nov 8, 2026. That day has passed.",
    });
  });

  it("says a span with no likeliest day by its months, or by its end once it's begun, with the sentence it rests on", () => {
    expect(stepAnswer({ nowLine: "USCIS's posted time ...", nowWindow: win("2027-01-10", "2027-03-12") }, i485)).toMatchObject({
      label: "I-485 decision, likely",
      figure: "January to March 2027",
      note: "USCIS's posted time ...",
    });
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-11-10", "2027-03-12") }, i485)).toMatchObject({ figure: "By Mar 12, 2027" });
  });

  it("lets a line with no window be the answer, and marks one that asks for a fact", () => {
    expect(stepAnswer({ nowLine: "Your priority date is current in the January 2027 bulletin.", nowWindow: null }, i485)).toMatchObject({ label: null, asks: false });
    expect(stepAnswer({ nowLine: "Add the day your I-485 was filed to see when it's likely decided.", nowWindow: null }, i485)).toMatchObject({ asks: true });
    expect(stepAnswer({ nowLine: null }, i485)).toBeNull();
  });
});
