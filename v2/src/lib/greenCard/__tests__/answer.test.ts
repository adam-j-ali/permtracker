import { describe, expect, it } from "vitest";

import type { CaseStepResult } from "@/lib/caseStepEstimate";
import type { RoadWindow } from "@/lib/caseRoadView";
import { stageDetail } from "@convex/lib/expectedStage";
import { longWait, stepAnswer, windowBrief } from "../answer";

const today = "2026-12-26";
const perm = { id: "perm", name: "PERM" } as const;
const i485 = { id: "i485", name: "I-485" } as const;
const win = (from: string, to: string, likely: string | null = null) => ({ step: "perm" as const, started: "2026-06-15", from, to, likely, today });

describe("stepAnswer", () => {
  it("prints the likeliest day large, and the range under it", () => {
    expect(stepAnswer({ nowLine: "Likely decided around ...", nowWindow: win("2027-01-05", "2027-01-18", "2027-01-13") }, perm)).toEqual({
      label: "PERM decision, likely around",
      figure: "Jan 13, 2027",
      note: "Between Jan 5 and Jan 18, 2027",
      asks: false,
      stage: null,
    });
  });

  it("keeps both years when the range crosses one", () => {
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-29", "2027-01-18", "2027-01-08") }, perm)?.note).toBe("Between Dec 29, 2026 and Jan 18, 2027");
  });

  it("never prints a day that's here or behind as one ahead", () => {
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-20", "2027-01-18", "2026-12-24") }, perm)).toMatchObject({ label: "PERM decision, likely", figure: "By Jan 18, 2027", note: null });
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-12-20", "2027-01-18", "2027-01-02") }, perm)).toMatchObject({ figure: "Jan 2, 2027", note: "By Jan 18, 2027 at the latest" });
    expect(stepAnswer({ nowLine: "A decision was likely by Nov 8, 2026. That day has passed.", nowWindow: win("2026-07-09", "2026-11-08") }, i485)).toMatchObject({
      label: "I-485 decision, was likely by",
      figure: "Nov 8, 2026",
      stage: "late",
      note: "A decision was likely by Nov 8, 2026. That day has passed.",
    });
    // USCIS's posted time: the day stands in the figure, so the note says only whose time it was.
    const posted = { ...win("2026-07-09", "2026-11-08"), datedBy: "USCIS's posted time (as of Dec 15, 2026)" };
    expect(stepAnswer({ nowLine: "By USCIS's posted time (as of Dec 15, 2026), a decision was likely by Nov 8, 2026.", nowWindow: posted }, i485)?.note).toBe("USCIS's posted time (as of Dec 15, 2026)");
  });

  it("says a span with no likeliest day by its months, or by its end once it's begun, with the sentence it rests on", () => {
    expect(stepAnswer({ nowLine: "USCIS's posted time ...", nowWindow: win("2027-01-10", "2027-03-12") }, i485)).toMatchObject({
      label: "I-485 decision, likely",
      figure: "January to March 2027",
      note: "USCIS's posted time ...",
    });
    expect(stepAnswer({ nowLine: "x", nowWindow: win("2026-11-10", "2027-03-12") }, i485)).toMatchObject({ figure: "By Mar 12, 2027" });
  });

  it("says a tested window is near, and one nobody tested only once it's late", () => {
    const at = (w: object) => stepAnswer({ nowLine: "x", nowWindow: { ...win("2027-01-05", "2027-01-18", "2027-01-13"), ...w } }, perm)?.stage;
    expect(at({ opens: "2027-01-05" })).toBe("soon");
    expect(at({ from: "2026-12-27", opens: "2026-12-27" })).toBe("any-day");
    expect(at({ from: "2026-12-27" })).toBeNull();
  });

  it("says how long a case DOL's line has passed has waited, with no day to name", () => {
    const pwd = { step: "pwd", filingDate: "2026-07-01", pwd: { passed: true } } as unknown as CaseStepResult;
    const nowLong = longWait(pwd, today);
    expect(nowLong).toEqual({ step: "pwd", since: "2026-07-01", days: 178 });
    expect(stepAnswer({ nowLine: "DOL has decided most of them.", nowWindow: null, nowLong }, null)).toEqual({
      label: "Wage determination",
      figure: "Waiting since Jul 1, 2026",
      note: "178 days so far. DOL has decided most of them.",
      asks: false,
      stage: "late",
    });
    expect(longWait({ ...pwd, pwd: { passed: false } } as unknown as CaseStepResult, today)).toBeNull();
  });

  it("gives a case DOL's line has passed a new day and the reason it's late, wherever the two stand together", () => {
    const w = { ...win("2027-01-30", "2027-01-30", "2027-01-30"), passed: true };
    expect(stepAnswer({ nowLine: "Now likely decided around Jan 30, 2027.", nowWindow: w }, perm)).toMatchObject({ label: "PERM decision, now likely around", figure: "Jan 30, 2027", stage: "late" });
    expect(windowBrief({ ...w, source: "estimate", basis: "line" } as RoadWindow, today)).toBe("Now likely around Jan 30, 2027");
    expect(stageDetail(w, today)).toBe("DOL is already deciding cases filed later");
  });

  it("lets a line with no window be the answer, and marks one that asks for a fact", () => {
    expect(stepAnswer({ nowLine: "Your priority date is current in the January 2027 bulletin.", nowWindow: null }, i485)).toMatchObject({ label: null, asks: false });
    expect(stepAnswer({ nowLine: "Add the day your I-485 was filed to see when it's likely decided.", nowWindow: null }, i485)).toMatchObject({ asks: true });
    expect(stepAnswer({ nowLine: null }, i485)).toBeNull();
  });
});
