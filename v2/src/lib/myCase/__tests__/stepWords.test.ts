/** The words for a step no estimate dates: the days in them, the clauses that depend on a date, and who gets which. */
import { describe, expect, it } from "vitest";

import { longDate } from "@convex/lib/months";
import { DACA_PAGE } from "@convex/lib/daca";
import { tpsDesignationOf } from "@convex/lib/tps";
import { roadStepLines } from "@/lib/caseRoadView";
import { i485PostedKey } from "@/lib/caseInquiry";
import type { EstimateCaseDates, StepFiguresPayload } from "@/lib/caseStepEstimates";
import { buildGreenCardHome } from "@/lib/greenCard/build";
import { stepAsk, stepWords } from "../stepWords";

const TODAY = "2026-12-25";
const words = (c: Record<string, unknown>) => stepWords(c, TODAY, (d) => longDate(d) ?? d);

describe("a step nothing dates", () => {
  it("says a K-1's interview as ahead, then as past, and asks for nothing it already has", () => {
    const k1 = { caseBasis: "k1", k1ApprovalDate: "2026-08-01", k1NvcReceivedDate: "2026-09-01" };
    expect(words(k1)?.text).toMatch(/^Next are the online DS-160/);
    expect(words({ ...k1, k1InterviewDate: "2027-01-10" })?.text).toMatch(/^The interview is January 10, 2027\./);
    expect(words({ ...k1, k1InterviewDate: "2026-12-10" })?.text).toMatch(/^The interview was December 10, 2026\./);
  });

  it("says an I-485 can be filed only after the wedding, and never by a K-2 child's own page", () => {
    const wed = { caseBasis: "k1", k1EntryDate: "2026-11-01", k1MarriageDate: "2026-12-01" };
    expect(words(wed)?.text).toBe("The I-485 can be filed now, after the wedding.");
    expect(words({ caseBasis: "k1", k1EntryDate: "2026-11-01" })).toBeNull();
    expect(words({ ...wed, k1EntryDate: "2026-09-02" })?.text).toMatch(/can be filed now/);
    expect(words({ ...wed, k1EntryDate: "2026-09-01" })?.text).toMatch(/^The wedding was more than 90 days after the entry, so talk to an immigration attorney/);
    expect(words({ ...wed, householdRole: "child", derivative: true, householdOf: "main" })?.text ?? "").not.toMatch(/wedding/i);
  });

  it("gives USCIS's own words for a country whose TPS period ran out with TPS still in force", () => {
    const d = tpsDesignationOf("SV")!;
    const c = { caseBasis: "tps", tpsCountry: "SV", i821FilingDate: "2025-02-01", i821ApprovalDate: "2025-10-01", eadApprovalDate: "2025-10-01" };
    expect(d.period!.to < TODAY).toBe(true);
    expect(words(c)?.text).toContain(d.uscis!.words);
    expect(stepWords(c, "2026-06-01", (x) => x)?.text).not.toContain(d.uscis!.words);
  });

  it("quotes USCIS on a first DACA request, never on a renewal", () => {
    const c = { caseBasis: "daca", dacaRequestType: "initial", i821dFilingDate: "2026-02-10", i821dBiometricsDate: "2026-03-01" };
    expect(words(c)?.source?.href).toBe(DACA_PAGE.url);
    expect(words({ ...c, dacaRequestType: "renewal" })).toBeNull();
  });

  it("says an asylee's I-485 only once asylum is granted and before it's filed", () => {
    const granted = { caseBasis: "asylum", i589FilingDate: "2023-05-01", asylumDecisionDate: "2026-06-01", asylumOfficeOutcome: "granted" };
    expect(words(granted)?.text).toMatch(/full year in the US since the grant/);
    expect(words(granted)?.text).toMatch(/a filing after that year may go faster\.$/);
    expect(words({ ...granted, asylumDecisionDate: "2025-12-25" })?.text).toMatch(/by decision day\.$/);
    expect(words({ ...granted, asylumOfficeOutcome: undefined })?.text ?? "").not.toMatch(/can be filed/);
    expect(words({ ...granted, i485FilingDate: "2026-07-01" })).toBeNull();
    expect(words({ caseBasis: "asylum", i589FilingDate: "2023-05-01" })?.text).toMatch(/^Next is the asylum interview\./);
    expect(words({ caseBasis: "asylum", i589FilingDate: "2023-05-01", asylumOfficeOutcome: "referred", asylumDecisionDate: "2026-02-01" })?.source?.href).toBe("/immigration-courts");
  });

  it("puts a refusal before the interview it came from, and a later 221(g) before the refusal", () => {
    const c = { caseBasis: "employment", greenCardPath: "consular", i140FilingDate: "2026-01-01", i140ApprovalDate: "2026-06-01", visaCurrent: true, consularInterviewDate: "2026-11-10" };
    expect(words({ ...c, visaRefusalDate: "2026-11-10" })?.text).toMatch(/^The visa was refused on November 10, 2026/);
    expect(words({ ...c, visaRefusalDate: "2026-11-10", consularAdminProcessingDate: "2026-12-01" })?.text).toMatch(/^The 221\(g\) began on December 1, 2026/);
  });

  it("asks for the one fact missing, and stops once it's there", () => {
    // A receipt says it's filed, never when: the day is what every window counts from.
    const i485 = { greenCardPath: "adjustment", i140ApprovalDate: "2025-01-05", i485ReceiptNumber: "IOE0000000012" };
    expect(stepAsk(i485)).toBe("Add the day your I-485 was filed to see the likely decision date.");
    expect(stepAsk({ ...i485, i485FilingDate: "2026-01-05" })).toBeNull();
    expect(stepAsk({ caseBasis: "n400", n400FilingDate: "2026-10-01" })).toMatch(/field office/);
    expect(stepAsk({ caseBasis: "n400", n400FilingDate: "2026-10-01", i485FieldOffice: "ATL" })).toBeNull();
    const daca = { caseBasis: "daca", i821dApprovalDate: "2026-02-01", eadApprovalDate: "2026-02-01" };
    expect(stepAsk(daca)).toMatch(/DACA ends/);
    expect(stepAsk({ ...daca, dacaExpirationDate: "2028-02-01" })).toBeNull();
  });
});

describe("a filed form's decision while the case is at biometrics", () => {
  const time = { min: 6, max: 6, office: null, postedOn: "2026-12-15", where: "SCOPS" };
  const set = { official: null, sample: null, community: null };
  const steps = Object.fromEntries(["i485", "ead", "ap", "i130"].map((k) => [k, set]));
  const figures = {
    steps,
    daca: { i821d: { initial: null, renewal: time }, ead: null },
    i485Posted: { [i485PostedKey({ category: "131A-FAM", office: null })]: time },
    unreadable: [],
  } as unknown as StepFiguresPayload;
  const lines = (c: Record<string, unknown>) => roadStepLines(figures, c as EstimateCaseDates, (d) => d, TODAY);

  it("is said once, under the step the person is at", () => {
    const daca = { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-11-10" };
    expect(Object.keys(lines(daca))).toEqual(["dacaBiometrics"]);
    expect(Object.keys(lines({ ...daca, i821dBiometricsDate: "2026-12-01" }))).toEqual(["dacaDecision"]);
  });

  it("dates a K-1's I-485 by the family-based time, and nothing before it's filed", () => {
    const k1 = { caseBasis: "k1", k1EntryDate: "2026-05-01", k1MarriageDate: "2026-06-01" };
    expect(lines(k1)).toEqual({});
    expect(lines({ ...k1, i485FilingDate: "2026-09-01" }).k1GreenCard).toMatch(/^By USCIS's posted time \(as of 2026-12-15\), 8 in 10 are decided by 2027-0[23]-/);
  });
});

describe("a home read without the personal-only facts", () => {
  it("says nothing from one being absent", () => {
    const c = { _id: "a", caseStatus: "i140", caseBasis: "employment", greenCardPath: "consular", i140FilingDate: "2026-01-01", i140ApprovalDate: "2026-06-01", visaCurrent: true, consularInterviewDate: "2026-11-10" };
    const home = (partial?: boolean) => buildGreenCardHome({ cases: [c], receipts: [], figures: {}, alerts: [], stepFigures: null, partial, today: TODAY } as never);
    expect(home()?.nowLine).toMatch(/^The interview was/);
    expect(home(true)?.nowLine).toBeNull();
  });
});
