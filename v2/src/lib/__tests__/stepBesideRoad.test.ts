import { describe, expect, it } from "vitest";

import type { StepFiguresPayload } from "../caseStepEstimates";
import { hereBeside } from "../stepBesideRoad";
import { MARKS, sampleStanding, type StepPeersPayload } from "../stepPeers";

const TODAY = "2026-12-26";
const months = [{ month: "2026-07", counted: 15000, share: 0.02, low: 0.01, high: 0.03, open: 0.98 }];
const figures = { steps: { n400: { measured: { asOf: "2026-12-25", months } } }, k1: { min: 14, max: 14, postedOn: "2026-12-15", where: "SCOPS" } } as unknown as StepFiguresPayload;
const at = (c: Record<string, unknown>) => hereBeside(c, TODAY, { peers: null, corpus: null, figures });

describe("the step a case is at, compared", () => {
  it("counts a petition on another road from its filing, beside USCIS's posted time", () => {
    const h = at({ caseBasis: "k1", k1FilingDate: "2026-02-10" })!;
    expect([h.beside, h.posted?.days, h.posted?.posted?.time.max]).toEqual([null, 319, 14]);
  });

  it("follows a naturalization to its interview", () => {
    expect(at({ caseBasis: "n400", n400FilingDate: "2026-07-10", n400BiometricsDate: "2026-08-05" })).toMatchObject({ title: "Interview", posted: { days: 169, month: { counted: 15000 } } });
  });

  it("counts recruitment until the PERM is filed, its own steps over or not", () => {
    const peers: StepPeersPayload = { today: TODAY, steps: {}, dol: null, premium: null, recruitment: { from: "2024-05", to: "2025-04", groups: { "": { cell: [6000, MARKS.map((m) => m + 70)], certified: 1, denied: 0 } } } };
    const days = { pwdDeterminationDate: "2026-08-03", pwdExpirationDate: "2027-06-30", jobOrderStartDate: "2026-09-07", jobOrderEndDate: "2026-10-08", sundayAdFirstDate: "2026-09-13", sundayAdSecondDate: "2026-09-20", noticeOfFilingStartDate: "2026-09-08", noticeOfFilingEndDate: "2026-09-22" };
    const h = (c: Record<string, unknown>) => hereBeside({ ...days, ...c }, TODAY, { peers, corpus: null, figures });
    expect(h({})).toMatchObject({ title: "Recruitment", beside: { when: "now", you: { days: 110 } } });
    expect(h({ eta9089FilingDate: "2026-12-01" })?.title).not.toBe("Recruitment");
  });

  it("says nothing of a road that's over, denied, or not begun", () => {
    expect(at({ caseBasis: "k1", k1FilingDate: "2026-02-10", k1DenialDate: "2026-11-02" })).toBeNull();
    expect(at({ caseBasis: "k1" })).toBeNull();
  });
});

describe("a road of its own, compared", () => {
  const daca = { steps: { i821d: { measured: { asOf: "2026-12-25", months } } }, daca: { i821d: { initial: null, renewal: null }, ead: null } } as unknown as StepFiguresPayload;
  const h = (dacaRequestType: string) => hereBeside({ caseBasis: "daca", dacaRequestType, i821dFilingDate: "2026-07-10", i821dBiometricsDate: "2026-08-05" }, TODAY, { peers: null, corpus: null, figures: daca });

  it("sets a renewal beside its filing month, and a first request beside nobody", () => {
    expect(h("renewal")?.posted?.month).toMatchObject({ who: expect.stringContaining("July 2026"), counted: 15000 });
    expect(h("initial")).toBeNull();
  });

  it("says nothing of a month with too few counted", () => {
    const thin = { steps: { n400: { measured: { asOf: "2026-12-25", months: [{ ...months[0]!, counted: 19 }] } } } } as unknown as StepFiguresPayload;
    expect(hereBeside({ caseBasis: "n400", n400FilingDate: "2026-07-10" }, TODAY, { peers: null, corpus: null, figures: thin })).toBeNull();
  });
});

describe("what a DACA month counts", () => {
  it("says it holds renewals and first requests together", () => {
    expect(sampleStanding({ months }, "I-821D", "2026-07-10")?.who).toContain("renewals and first requests together, filed in July 2026");
    expect(sampleStanding({ months }, "N-400", "2026-07-10")?.who).not.toContain("first requests");
  });
});
