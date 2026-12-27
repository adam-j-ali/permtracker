import { describe, expect, it } from "vitest";

import type { StepFiguresPayload } from "../caseStepEstimates";
import { comparePosted, postedPace } from "../stepPosted";

const TODAY = "2026-12-26";
const time = (min: number, max = min, where = "Service Center Operations (SCOPS)") => ({ min, max, postedOn: "2026-12-15", where });
const months = [{ month: "2026-07", counted: 15000, share: 0.02, low: 0.01, high: 0.03, open: 0.98 }];
const FIGURES = {
  steps: { n400: { measured: { asOf: "2026-12-25", months } }, k1: { measured: null }, o1: { measured: { asOf: "2026-12-25", months } } },
  k1: time(14),
  o1: time(17),
  n400: { office: "NEW", time: time(15, 15, "Newark field office") },
} as unknown as StepFiguresPayload;
const go = (key: string, when: "now" | "done", c: Record<string, unknown>, on: string | null = null) => comparePosted(key, when, c, FIGURES, TODAY, on);

describe("a step beside USCIS's posted time", () => {
  it("counts from the form's filing, whichever step of the road it's at", () => {
    const c = go("n400Interview", "now", { caseBasis: "n400", i485FieldOffice: "NEW", n400FilingDate: "2026-07-10", n400BiometricsDate: "2026-08-05" })!;
    expect([c.days, c.posted?.time.max, c.month?.share.toFixed(2)]).toEqual([169, 15, "0.02"]);
    expect(postedPace(c.days, c.posted!)).toBe("within");
  });

  it("still says how the filing month stands when USCIS times the form by office and the case names none", () => {
    expect(go("n400Biometrics", "now", { caseBasis: "n400", n400FilingDate: "2026-07-10" })).toMatchObject({ posted: null, month: { counted: 15000 } });
    expect(go("n400Biometrics", "now", { caseBasis: "n400", n400FilingDate: "2024-01-10" })).toBeNull();
  });

  it("sets a decision beside it only when it's recent, and never a premium petition", () => {
    const k1 = { caseBasis: "k1", k1FilingDate: "2025-06-02" };
    expect(go("k1Decision", "done", { ...k1, k1ApprovalDate: "2026-11-02" }, "2026-11-02")?.days).toBe(518);
    expect(go("k1Decision", "done", { ...k1, k1ApprovalDate: "2026-02-02" }, "2026-02-02")).toBeNull();
    expect(go("o1Decision", "now", { caseBasis: "o1", o1FilingDate: "2026-07-10", o1Premium: "yes" })).toBeNull();
  });

  it("leaves out the filing month of a form filed for many reasons", () => {
    expect(go("o1Decision", "now", { caseBasis: "o1", o1FilingDate: "2026-07-10" })?.month).toBeNull();
  });
});

it("is past the time only once the slowest office's has gone by", () => {
  expect([200, 400, 700].map((d) => postedPace(d, { low: 300, high: 600 }))).toEqual(["within", "some", "past"]);
});
