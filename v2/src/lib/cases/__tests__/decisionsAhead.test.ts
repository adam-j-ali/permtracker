import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { roadEstimateWindow } from "@/lib/caseRoadView";
import { caseStepEstimate, caseStepInputOf, type CaseStepCase } from "@/lib/caseStepEstimate";
import type { EstimateCaseDates, StepFiguresPayload } from "@/lib/caseStepEstimates";
import type { Doc } from "@convex/_generated/dataModel";
import { waitingCaseRow, type WaitingCaseField } from "@convex/lib/waitingCase";
import { TEST_CORPUS } from "../../../../test-utils/app-corpus";
import { TEST_RFI_CLOCK } from "../../../../test-utils/rfi-clock";
import { decisionsAhead, decisionsAnswer, decisionScale } from "../decisionsAhead";

const TODAY = "2026-10-30";
const perm = (employerName: string, filed: string, more: object = {}) => ({ employerName, caseStatus: "eta9089", pwdFilingDate: "2025-01-02", pwdDeterminationDate: "2025-06-02", eta9089FilingDate: filed, ...more });
const wage = { employerName: "wage", caseStatus: "pwd", pwdFilingDate: "2026-10-10" };
/** The case as the server sends it, whatever else it holds. */
const sent = (c: object) => waitingCaseRow({ ...c, notes: [{ content: "Call HR" }], documents: [{ name: "Offer" }] } as unknown as Doc<"cases">, []);
const list = (rows: readonly object[], corpus: typeof TEST_CORPUS | null = TEST_CORPUS, figures: StepFiguresPayload | null = null) => decisionsAhead(rows.map(sent), corpus, () => figures, TODAY);

/** What the case's own page dates it by: the whole case, by the same rule (useRoadWindow). */
const pageWindow = (c: object, figures: StepFiguresPayload | null, corpus = TEST_CORPUS) => roadEstimateWindow(caseStepEstimate(caseStepInputOf(c, corpus, TODAY)), figures, c);

const posted = (months: number) => ({ min: months, max: months, postedOn: "2026-10-01", where: "Service Center Operations" });
const none = { official: null, measured: null, community: null };
const people = (days: number) => ({ median: days, p25: days - 40, p75: days + 40, n: 40, windowDays: 365 });
const FIGURES = {
  steps: Object.fromEntries(["i485", "ead", "ap", "i130", "i140", "i821", "tpsEad", "i821d", "dacaEad", "n400", "o1", "opt", "i751", "h4", "h4Stay", "k1"].map((s) => [s, none])),
  i140: { premium: people(60), regular: people(200), premiumNiw: people(90), regularNiw: people(400) },
  petitions: { "I-526E|526IP": posted(30), "I-526|133IP": posted(60), "I-130|134A-IR": posted(17), "I-360|135D-RW": posted(15), "I-129|137-H1B3": posted(12) },
  petitionVisas: { h1b: { ...posted(6), max: 16 }, cw1: posted(14) },
  i485Posted: { "131A": posted(24), "131A-FAM": posted(20), "131B": posted(28) },
  office: { name: "Tampa", i485: people(300), interview: people(50), transfer: people(120) },
  tps: { i821: { LB: posted(9) }, ead: { LB: posted(12) } },
  daca: { i821d: { renewal: posted(5), initial: null }, ead: posted(6) },
  n400: { office: "TAM", time: posted(8) },
  o1: posted(16), opt: posted(6), i751: posted(30), h4: posted(10), h4Stay: posted(11), k1: posted(13),
  unreadable: [],
} as unknown as StepFiguresPayload;

const FILED = "2026-09-08";
/** One case waiting on USCIS for every kind the list can date, and each fact that moves its day. */
const AT_USCIS: Record<string, object> = {
  "an I-140 after its PERM": perm("a", "2025-01-15", { eta9089CertificationDate: "2026-08-01", ebCategory: "EB-2", i140FilingDate: FILED }),
  "an I-140 on premium processing asked for later": { ebCategory: "EB-1C", i140FilingDate: FILED, i140PremiumProcessing: true, i140I907ReceivedDate: "2026-10-12" },
  "an I-140 whose request for evidence was answered": { ebCategory: "EB-2", i140FilingDate: FILED, i140PremiumProcessing: true, rfeEntries: [{ id: "r", title: "PRIVATE", form: "I-140", receivedDate: "2026-09-20", responseSubmittedDate: "2026-10-20" }] },
  "a waiver by its older category": { i140Category: "EB-2-NIW", i140ReceiptDate: FILED },
  "an investor's I-526E": { ebCategory: "EB-5", i140FilingDate: FILED, receiptChecks: { i140ReceiptNumber: { receipt: "LIN3512345678", form: "I-526E" } } },
  "a religious worker's I-360": { ebCategory: "EB-4", petitionKind: "eb4-religious", i140FilingDate: FILED },
  "an H-1B petition for an extension": { caseType: "h1b", petitionKind: "h1b-extension", h1bFilingDate: FILED },
  "an H-1B petition that doesn't say what it asks for": { caseType: "h1b", h1bFilingDate: FILED },
  "a CW-1 petition": { caseType: "cw1", h2PetitionFilingDate: FILED },
  "an I-130": { caseBasis: "family", familyCategory: "IR", i130FilingDate: FILED },
  "an I-485": { ebCategory: "EB-2", i140FilingDate: "2025-01-02", i140ApprovalDate: "2025-06-02", i485FilingDate: FILED },
  "an I-485 moved to a field office": { ebCategory: "EB-2", i485ReceiptDate: "2026-03-02", i485TransferDate: FILED },
  "an I-485 after its interview": { caseBasis: "asylum", i485FilingDate: "2026-03-02", i485InterviewDate: "2026-10-05" },
  "a TPS case before its biometrics": { caseBasis: "tps", tpsCountry: "LB", i821FilingDate: FILED },
  "a TPS case's work permit": { caseBasis: "tps", tpsCountry: "LB", i821FilingDate: FILED, i821BiometricsDate: "2026-10-01", eadFilingDate: FILED },
  "a DACA renewal": { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: FILED, i821dBiometricsDate: "2026-10-01" },
  "naturalization after the biometrics": { caseBasis: "n400", i485FieldOffice: "TAM", n400FilingDate: FILED, n400BiometricsDate: "2026-10-01" },
  "naturalization before them": { caseBasis: "n400", i485FieldOffice: "TAM", n400FilingDate: FILED },
  "an O-1": { caseBasis: "o1", o1FilingDate: FILED },
  "an O-1 on premium processing": { caseBasis: "o1", o1FilingDate: FILED, o1Premium: "yes", o1RfeIssuedDate: "2026-09-25", o1RfeResponseDate: "2026-10-15" },
  "OPT": { caseBasis: "opt", optFilingDate: FILED },
  "OPT on premium processing": { caseBasis: "opt", optFilingDate: FILED, premiumStartDate: "2026-10-01" },
  "an I-751 before its biometrics": { caseBasis: "i751", i751FilingDate: FILED },
  "an I-751 after them": { caseBasis: "i751", i751FilingDate: FILED, i751BiometricsDate: "2026-10-01" },
  "an H-4 work permit": { caseBasis: "h4", h4FilingDate: FILED },
  "an H-4 stay": { caseBasis: "h4", h4StatusOnly: true, i539FilingDate: FILED },
  "a K-1 petition": { caseBasis: "k1", k1FilingDate: FILED },
  "a K-1's I-485": { caseBasis: "k1", k1FilingDate: "2025-01-02", k1ApprovalDate: "2025-08-02", k1EntryDate: "2026-07-01", k1MarriageDate: "2026-08-01", i485FilingDate: FILED },
};

/**
 * What the estimates' own types name and the server leaves out, each for its reason. A field the estimates come to read
 * later is in neither list, and the typecheck fails until it's in one.
 */
type LeftOut =
  // `atDol` answers it: closed, decided at DOL, or already past it.
  | "caseStatus" | "pwdDeterminationDate" | "eta9089CertificationDate" | "eta9089DenialDate" | "liveStatusIsFinal"
  | "i130ReceiptNumber" | "i140ReceiptNumber" | "i485ReceiptNumber" | "i485jReceiptNumber" | "eadReceiptNumber" | "apReceiptNumber"
  | "nvcSentDate" | "nvcReceivedDate" | "nvcCaseNumber"
  // The list dates no travel document, and an I-485's biometrics end no wait.
  | "apFilingDate" | "apApprovalDate" | "apDenialDate" | "i485BiometricsDate"
  // Sent cut down: of the requests for information, those that aren't the audit's own letter, so its days aren't needed.
  | "rfeEntries" | "rfiEntries" | "eta9089AuditDate" | "eta9089AuditDueDate" | "eta9089AuditResponseDate" | "receiptChecks";
type Undecided = Exclude<Extract<keyof CaseStepCase | keyof EstimateCaseDates, keyof Doc<"cases">>, WaitingCaseField | LeftOut>;
const nothingUndecided: [Undecided] extends [never] ? true : Undecided = true;

describe("the decisions coming", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(`${TODAY}T16:00:00Z`), toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("lists the soonest first, each on the day its own case page gives", () => {
    const rows = [perm("later", "2026-02-10"), perm("sooner", "2026-01-15"), wage];
    const got = list(rows);
    expect(new Set(got.map((d) => d.what))).toEqual(new Set(["PERM decision", "Wage determination"]));
    const days = got.map((d) => d.w!.likely!);
    expect(days).toEqual([...days].sort());
    for (const c of rows) expect(got.find((d) => d.c.employerName === c.employerName)!.w).toEqual(pageWindow(c, null));
  });

  it.each(Object.entries(AT_USCIS))("%s: the days the case's own page gives, from the fields the server sends", (_, c) => {
    const page = pageWindow(c, FIGURES);
    expect(page).not.toBeNull();
    expect(list([c], TEST_CORPUS, FIGURES)).toMatchObject([{ agency: "USCIS", w: page }]);
  });

  it("dates an H-1B petition by the time for its own kind, and both ends without one, each petition named as itself", () => {
    const [kind, any, religious] = ["an H-1B petition for an extension", "an H-1B petition that doesn't say what it asks for", "a religious worker's I-360"].map((k) => list([AT_USCIS[k]!], TEST_CORPUS, FIGURES)[0]!);
    expect(kind).toMatchObject({ what: "H-1B petition decision", w: { from: "2027-09-08", to: "2027-09-08", started: FILED } });
    expect(any).toMatchObject({ what: "H-1B petition decision", w: { from: "2027-03-10", to: "2028-01-08" } });
    expect(religious!.what).toBe("I-360 decision");
    // Decided, taken back, premium or answering a request: the posted time dates none of them.
    for (const more of [{ h1bApprovalDate: "2026-10-20" }, { h1bDenialDate: "2026-10-20" }, { petitionRevokedDate: "2026-10-20" }, { premiumStartDate: FILED }, { rfeEntries: [{ id: "r", title: "RFE", form: "I-129", receivedDate: "2026-10-01" }] }])
      expect(list([{ ...AT_USCIS["an H-1B petition for an extension"], ...more }], TEST_CORPUS, FIGURES)).toEqual([]);
  });

  it("dates a PERM with no DOL status from its own open request for information, as its page does, and an audit's letter as no request", () => {
    const corpus = { ...TEST_CORPUS, rfiClock: TEST_RFI_CLOCK };
    const request = { id: "r", title: "PRIVATE", receivedDate: "2026-10-12", responseDueDate: "2026-11-11", createdAt: 1 };
    const asked = perm("asked", "2026-01-15", { rfiEntries: [request] });
    const audited = perm("audited", "2026-01-15", { rfiEntries: [request], eta9089AuditDate: "2026-10-12" });
    const got = list([asked, audited], corpus);
    expect(got[0]).toMatchObject({ c: { employerName: "asked" }, w: { likely: "2026-11-16" } });
    for (const [i, c] of [asked, audited].entries()) expect(got[i]!.w).toEqual(pageWindow(c, null, corpus));
    expect(got[1]!.w).toEqual(pageWindow(perm("plain", "2026-01-15"), null, corpus));
    expect(JSON.stringify(got)).not.toContain("PRIVATE");
  });

  it("puts a PERM DOL's line has gone past first, with how long it has waited and no day", () => {
    const [first, second] = list([perm("in line", "2026-01-15"), perm("passed", "2025-06-10")]);
    expect(first).toMatchObject({ c: { employerName: "passed" }, when: "Waiting since Jun 10, 2025", stage: "late", w: null });
    expect(second!.c).toMatchObject({ employerName: "in line" });
  });

  it("is sent, or leaves out for a reason, every field the estimates read", () => expect(nothingUndecided).toBe(true));

  it("says nothing of a decided case, a closed one, or any case when DOL's figures couldn't be read", () => {
    expect(list([perm("certified", "2026-01-15", { eta9089CertificationDate: "2026-10-20" }), perm("closed", "2026-01-15", { caseStatus: "closed" })])).toEqual([]);
    expect(list([wage], null)).toEqual([]);
  });
});

describe("the line over them", () => {
  const w = { step: "perm", from: "2026-12-28", to: "2027-02-25", source: "estimate" } as const;
  const next = { stage: "soon", when: "Likely around Jan 2, 2027", w } as const;
  const now = { stage: "any-day", when: "Likely around Dec 29, 2026", w } as const;
  const long = { stage: "late", when: "Waiting since Nov 3, 2025", w: null } as const;
  const passed = { stage: "late", when: "Now likely around Jan 5, 2027", w } as const;
  it.each([
    [[next], "The next decision is likely around Jan 2, 2027"],
    [[now, now, next], "2 decisions could come any day now, and the next is likely around Jan 2, 2027"],
    [[long, next], "1 case is later than expected, and the next decision is likely around Jan 2, 2027"],
    [[long, long, now], "2 cases are later than expected, and 1 decision could come any day now"],
    [[long], "1 case is later than expected"],
    [[long, passed, next], "2 cases are later than expected, and the next decision is likely around Jan 5, 2027"],
  ])("%#", (rows, words) => expect(decisionsAnswer(rows)).toBe(words));
});

describe("the months over the bars", () => {
  it("runs from this month to the last window's, five names at most, with the year where it turns", () => {
    const scale = decisionScale([{ step: "perm", from: "2027-01-05", to: "2027-07-20", source: "estimate" }], TODAY);
    expect(scale.ticks.map((t) => t.label)).toEqual(["Oct ’26", "Jan ’27", "Apr", "Jul"]);
    expect([scale.at("2026-10-01"), scale.at("2027-08-01")]).toEqual([0, 100]);
  });
});
