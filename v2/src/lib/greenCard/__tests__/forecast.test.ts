import { addDays, format, parseISO } from "date-fns";
import { describe, expect, it } from "vitest";

import { buildGreenCardHome, type HomeCaseInput, type HomeInput, type HomeReceiptInput } from "../build";
import { consulateAsk, homeForecast, lineAsk, type HomePlanFigures } from "../forecast";
import { compareLine, monthWindow } from "../home";
import { caseStepEstimate } from "@/lib/caseStepEstimate";
import { caseRoadView, roadEstimateLines } from "@/lib/caseRoadView";
import { buildStepFigures } from "@/lib/caseStepFigures";
import { parseSummary, reportedSummaryKey, type PlaceSummary, type ReportedSummary } from "@/lib/reportedSummary";
import { stepFiguresRequestOf } from "@/lib/stepFiguresRequest";
import { parseUscisPosted } from "@/lib/uscisPosted";
import { digestRoadRowsOf, roadDecisionLine } from "@convex/lib/digestRoads";
import { TEST_RFI_CLOCK } from "../../../../test-utils/rfi-clock";
import { POSTED_JSON, SUMMARY_BODIES } from "../../../../test-utils/step-figure-docs";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { estimateScheduling } from "@/lib/consular/interviewEstimate";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { formatInt } from "@/lib/format";
import type { ReceiptFigures } from "@/lib/myReceipts";
import { getI140ProcessingTime, PROCESSING_TIMES_AS_OF } from "@/lib/processing-times/i140ProcessingTimes";
import { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPTS } from "@/lib/uscis/exampleReceipts";
import { longDate, shortDate } from "@convex/lib/months";

/**
 * "Your green card" for a person waiting on their own employment-based case: a window for the step they're at and every
 * step ahead, from the site's own engines (the case page's DOL estimate, the green card planner, USCIS's posted times,
 * the consulate's scheduling); their place in DOL's line and in the green card line; and each of their numbers against
 * the usual for its form. Every figure comes from what the account holds; a missing one is said in words.
 */

const TODAY = "2026-12-09";

/** The planner's figures, made up for the tests: every span in days, one bulletin line moving 10 days a month. */
const PLAN: HomePlanFigures = {
  figures: {
    spans: {
      pwd: { low: 150, mid: 180, high: 210 },
      recruitment: { low: 60, mid: 90, high: 150 },
      perm: { low: 430, mid: 480, high: 520 },
      i140Prep: { low: 20, mid: 30, high: 60 },
      i140: { EB2: { low: 120, mid: 150, high: 180 }, EB3: { low: 130, mid: 160, high: 200 } },
      i485: { low: 180, mid: 240, high: 330 },
      ead: { low: 90, mid: 120, high: 150 },
      ap: { low: 120, mid: 150, high: 200 },
      consular: { low: 60, mid: 120, high: 240 },
    },
    pace: {
      "EB2|india": { latest: { kind: "date", iso: "2025-01-01" }, movedDays: 120, spanMonths: 12, retrogressions: [] },
      "EB2|worldwide": { latest: { kind: "current" }, movedDays: null, spanMonths: null, retrogressions: [] },
    },
    bulletinMonth: "2026-12",
  },
  asOf: { perm: "2026-12-08", pwd: "2026-12-08" },
};

/** An EB-2 case born in India, its I-140 filed in September and waiting. */
const I140_CASE: HomeCaseInput = {
  _id: "c140",
  caseStatus: "i140",
  caseBasis: "employment",
  ebCategory: "EB-2",
  countryOfBirth: "IN",
  pwdFilingDate: "2025-01-10",
  pwdDeterminationDate: "2025-05-01",
  eta9089FilingDate: "2025-09-01",
  eta9089CertificationDate: "2026-08-20",
  i140FilingDate: "2026-09-15",
};

const home = (over: Partial<HomeInput>) =>
  buildGreenCardHome({ cases: [I140_CASE], receipts: [], figures: {}, alerts: [], today: TODAY, ...over })!;

describe("a window for the step the person is at and every step ahead", () => {
  it("asks for the date that can't be right as the thing to do now, and dates no step until it's fixed", () => {
    const h = home({ plan: PLAN, cases: [{ ...I140_CASE, i140FilingDate: "2025-08-03" }] });
    expect(h.next.every((s) => !s.window && !s.note)).toBe(true);
    expect(h.doNow?.label).toMatch(/^Fix a date on this case: .*Aug 3, 2025\) is before .*202[56]\)$/);
    expect(home({ plan: PLAN }).doNow?.label ?? "").not.toMatch(/^Fix a date/);
  });

  it("dates each step from the case's own dates with the planner's figures, and says what each rests on", () => {
    const h = home({ plan: PLAN });
    // The I-140, filed Sep 15: 120 to 180 days on.
    expect(h.nowLine).toBe("Likely decided January to March 2027.");
    expect(h.next.map((s) => [s.label, s.window])).toEqual([
      ["Visa availability", "December 2028"],
      ["I-485 or consular processing", "June to November 2029"],
      ["Green card", "June to November 2029"],
    ]);
    expect(h.next[0]!.note).toBe("How fast the State Department's visa bulletin has moved for your category and country");
    // How they'll finish isn't said, so the step gives both ways, each with its source.
    expect(h.next[1]!.note).toMatch(/^In the US, with an I-485: USCIS's typical employment-based times, the last four quarters\. Abroad, with consular processing: \d/);
    expect(h.next[1]!.note).toMatch(/National Visa Center's document review and an embassy interview, from the State Department's records\.$/);
  });

  it("says a line that's current has no wait", () => {
    const h = home({ cases: [{ ...I140_CASE, countryOfBirth: "DE" }], plan: PLAN });
    expect(h.next[0]).toMatchObject({ label: "Visa availability", note: "Current in the newest bulletin: no wait" });
  });

  it("says what to add when a step can't be dated from what the case holds, never a made-up range", () => {
    const noCountry = home({ cases: [{ ...I140_CASE, countryOfBirth: undefined }], plan: PLAN });
    expect(noCountry.nowLine).toBe("Likely decided January to March 2027.");
    expect(noCountry.next[0]).toMatchObject({ window: null, note: "Add your country of birth to the case to date this step." });
    expect(noCountry.next[1]!.window).toBeNull();

    const noCategory = home({ cases: [{ ...I140_CASE, ebCategory: undefined }], plan: PLAN });
    expect(noCategory.nowLine).toBeNull();
    expect(noCategory.next.every((s) => s.window === null)).toBe(true);
    expect(noCategory.next[0]).toMatchObject({ asks: "ebCategory", note: "Add your preference category to the case to date this step." });
    expect(noCountry.next[0]).toMatchObject({ asks: "countryOfBirth", usual: null });
  });

  it("gives a step it can't date its usual time, whose and as of when, and a dated one only its window", () => {
    const filed: HomeCaseInput = { _id: "p", caseStatus: "eta9089", caseBasis: "employment", eta9089FilingDate: "2026-06-01" };
    const usual = (extra: Partial<HomeCaseInput>, over: Partial<HomeInput> = {}) => home({ cases: [{ ...filed, ...extra }], plan: PLAN, ...over }).next.map((s) => s.usual ?? null);
    const [petition, line, green] = usual({});
    // No category yet: both kinds a PERM can end in, and the bulletin's line has no usual time.
    expect(petition).toMatchObject({ figure: expect.stringMatching(/^within [\d.]+ to [\d.]+ months$/), source: expect.stringMatching(/^For 8 in 10 EB-2 and EB-3 I-140s \(USCIS's posted time, \w+ \d+, 20\d\d\)$/) });
    expect(line).toBeNull();
    expect(green?.source).toMatch(/^In the US, with an I-485: USCIS's typical employment-based times, the last four quarters\. Abroad, with consular processing: /);
    // A Schedule A nurse needs no PERM, so that petition's long wait never stretches this road's range.
    const nurse = getI140ProcessingTime("EB-3")!.subtypes.find((k) => k.code === "NUR")!.months80;
    expect(petition!.figure).not.toContain(` ${nurse} `);
    const eb2 = getI140ProcessingTime("EB-2")!.subtypes[0]!.months80;
    expect(usual({ ebCategory: "EB-2" }, { plan: null })[0]).toMatchObject({ figure: `within ${eb2} months`, source: expect.stringMatching(/^For 8 in 10 EB-2 I-140s/) });
    // Nothing read, nothing said; a step with a window says that and no more.
    expect(usual({}, { plan: null })[2]).toBeNull();
    expect(home({ plan: PLAN }).next.every((s) => s.window && !s.usual)).toBe(true);
  });

  it("asks for the day the first form was filed only once the road has reached that form", () => {
    const ask = (c: Partial<HomeCaseInput>) => home({ cases: [{ _id: "p", caseBasis: "employment", ebCategory: "EB-2", ...c } as HomeCaseInput], plan: PLAN }).places?.find((p) => p.key === "line")?.asks;
    expect(ask({ caseStatus: "pwd", pwdFilingDate: "2026-06-01" })).toBe("later");
    expect(ask({ caseStatus: "eta9089", pwdDeterminationDate: "2026-06-01", caseNumber: "G-100-26015-000000" })).toBe("filed");
  });

  it("says a step running past its usual end is taking longer than most, and dates the steps after it from today", () => {
    // Recruitment from a wage determination of Jul 1: most file 60 to 150 days on, by late November.
    const recruiting: HomeCaseInput = { _id: "r", caseStatus: "recruitment", caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdFilingDate: "2026-01-01", pwdDeterminationDate: "2026-07-01" };
    const h = home({ cases: [recruiting], plan: PLAN });
    expect(h.nowLine).toBe("Most cases are past this step by November 2026.");
    // The PERM counted from today, Dec 9: DOL's 430 to 520 days.
    expect(h.next[0]).toMatchObject({ label: "PERM", window: "February to May 2028", note: "Counted from today, since the step you're at usually ends by now" });
  });

  it("counts a case's recruitment from its own first step, and calls that day what it is", () => {
    // The same wage determination, with the job order begun Nov 2: 60 to 150 days on is January to April, still ahead.
    const recruiting: HomeCaseInput = { _id: "r", caseStatus: "recruitment", caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdFilingDate: "2026-01-01", pwdDeterminationDate: "2026-07-01", jobOrderStartDate: "2026-11-02" };
    const h = home({ cases: [recruiting], plan: PLAN });
    expect(h.nowLine).toBe("Likely filed with DOL January to April 2027.");
    expect(h.nowWindow).toMatchObject({ started: "2026-11-02", startedAs: "Started", from: "2027-01-01", to: "2027-04-01" });
    // Begun in May, it's past the usual days: its bar still says the day it started, never a filing.
    expect(home({ cases: [{ ...recruiting, jobOrderStartDate: "2026-05-04", pwdDeterminationDate: "2026-04-01" }], plan: PLAN }).nowWindow).toMatchObject({ started: "2026-05-04", startedAs: "Started" });
  });

  it("never says a step still to come is likely in months already gone", () => {
    // An I-485 filed Mar 2 usually ends July to October 2026, and the card comes at that same decision.
    const late = home({ cases: [{ _id: "l", caseStatus: "i485", caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", i140ApprovalDate: "2025-08-01", i485FilingDate: "2026-01-02" } as HomeCaseInput], plan: PLAN, stepFigures: null, today: "2027-12-27" });
    expect(late.nowLine).toMatch(/^Most cases are past this step by /);
    expect(late.next.at(-1)).toMatchObject({ label: "Green card", window: null });
    expect(late.next.at(-1)!.note ?? "").not.toContain("Counted from today");
  });

  it("says the card follows the decision it comes after", () => {
    expect(home({ plan: PLAN }).next[2]).toMatchObject({ label: "Green card", note: "When the I-485 is approved; the card follows by mail" });
  });

  it("says so when the figures couldn't be read", () => {
    const h = home({ plan: null });
    expect(h.next[0]).toMatchObject({ window: null, note: "The figures for this step couldn't be read just now." });
  });

  it("dates a waiting PERM with the case page's own estimate, and the steps after it from there", () => {
    const today = "2026-10-30";
    const permCase: HomeCaseInput = {
      _id: "cperm",
      caseStatus: "eta9089",
      caseBasis: "employment",
      ebCategory: "EB-2",
      countryOfBirth: "IN",
      eta9089FilingDate: "2026-01-15",
      caseNumber: "G-100-26015-123456",
      liveStatus: "ANALYST REVIEW",
    };
    const own = caseStepEstimate({
      corpus: CORPUS,
      caseStatus: "eta9089",
      caseNumber: "G-100-26015-123456",
      eta9089FilingDate: "2026-01-15",
      liveStatus: "ANALYST REVIEW",
      today,
    });
    if (own.step !== "perm" || own.perm.estimate?.kind !== "date") throw new Error("the fixture should date the PERM");
    const est = own.perm.estimate;
    const h = home({ cases: [permCase], corpus: CORPUS, plan: PLAN, today });
    // The road's line under the PERM is the case page's, word for word.
    expect(h.nowLine).toBe(roadEstimateLines(own, (d) => shortDate(d) ?? d, today).perm);
    // The I-140 comes after the PERM's own window, its preparation and USCIS's time.
    const plus = (d: string, n: number) => format(addDays(parseISO(d), n), "yyyy-MM-dd");
    expect(h.next[0]!.label).toBe("I-140");
    expect(h.next[0]!.window).toBe(monthWindow(plus(est.earliestDate ?? est.estimatedDate, 20 + 120), plus(est.latestDate ?? est.estimatedDate, 60 + 180)));
  });

  it("keeps a pending I-485's window on USCIS's posted time, the case page's rule", () => {
    const pending: HomeCaseInput = { ...I140_CASE, caseStatus: "i485", greenCardPath: "adjustment", i140FilingDate: "2026-01-10", i140ApprovalDate: "2026-02-01", i485FilingDate: "2026-06-01" };
    const h = home({ cases: [pending], plan: PLAN, stepFigures: STEP_FIGURES });
    expect(h.nowLine).toBe("By USCIS's posted time (as of Nov 20, 2026), 8 in 10 are decided by Apr 1, 2027 at the slowest office.");
    // Started on Dec 1, read on Dec 9: said by its end, never as a window still ahead.
    expect(h.next[0]).toMatchObject({ label: "Green card", window: "by April 2027" });
  });

  it("dates a consular case's interview from its consulate's scheduling", () => {
    const consular: HomeCaseInput = {
      ...I140_CASE,
      caseStatus: "consular",
      greenCardPath: "consular",
      i140ApprovalDate: "2025-06-12",
      nvcDocumentarilyCompleteDate: "2026-07-10",
      consularPost: "mumbai",
    };
    const readings = [
      { asOf: "2026-06-01", month: "2025-10" },
      { asOf: "2026-09-01", month: "2025-12" },
      { asOf: "2026-12-01", month: "2026-02" },
    ];
    const est = estimateScheduling(readings, "2026-07");
    if (est.kind !== "estimate") throw new Error("the fixture should date the interview");
    const h = home({ cases: [consular], plan: PLAN, consulate: { name: "Mumbai", readings, pausedSince: null } });
    // The month the post is scheduling now leads, then when NVC should reach this case at its pace.
    expect(h.nowLine).toMatch(/^Mumbai is scheduling cases complete in [A-Z][a-z]+ \d{4} now\. /);
    expect(h.nowLine).toContain(`At the pace so far, NVC should schedule your interview ${monthWindow(est.reach.early, est.reach.late ?? est.reach.early)}.`);
    expect(consulateAsk(consular)).toEqual({ post: "mumbai", month: "2026-07", kind: "employment" });
  });

  it("dates a case at the National Visa Center from State's weekly page", () => {
    const atNvc: HomeCaseInput = { ...I140_CASE, caseStatus: "consular", greenCardPath: "consular", i140ApprovalDate: "2025-06-12", ds260SubmittedDate: "2026-11-01" };
    const nvc = [{ asOf: "2026-12-07", createdThrough: "2026-12-01", reviewedThrough: "2026-09-24", creationLagDays: 6, reviewLagDays: 74 }];
    const h = home({ cases: [atNvc], plan: PLAN, nvc });
    expect(h.nowLine).toBe("NVC should reach documents sent November 1, 2026 about January 14, 2027.");
    expect(h.nowWindow).toMatchObject({ started: "2026-11-01", startedAs: "Sent", likely: "2027-01-14" });
    expect(h.nvc).toMatchObject({ key: "documents", line: h.nowLine });
  });

  it("gives the sample case no estimate: its dates aren't the person's", () => {
    const sample = { ...I140_CASE, _id: "s", isSample: true };
    const h = buildGreenCardHome({ cases: [sample], receipts: [], figures: {}, alerts: [], plan: PLAN, corpus: CORPUS, today: TODAY })!;
    expect(h.sample).toBe(true);
    expect(h.nowLine ?? null).toBeNull();
    expect(h.next.every((s) => s.window === null)).toBe(true);
  });
});

describe("the person's place in line", () => {
  it("places a waiting PERM in DOL's line: the cases ahead and DOL's likely decision, as the case page counts them, dated", () => {
    const today = "2026-10-30";
    const permCase: HomeCaseInput = {
      _id: "cperm",
      caseStatus: "eta9089",
      caseBasis: "employment",
      eta9089FilingDate: "2026-01-15",
      caseNumber: "G-100-26015-123456",
      liveStatus: "ANALYST REVIEW",
    };
    const own = caseStepEstimate({ corpus: CORPUS, caseStatus: "eta9089", caseNumber: "G-100-26015-123456", eta9089FilingDate: "2026-01-15", liveStatus: "ANALYST REVIEW", today });
    if (own.step !== "perm" || own.perm.casesAhead === null) throw new Error("the fixture should count the cases ahead");
    const h = home({ cases: [permCase], corpus: CORPUS, today });
    const place = h.places!.find((p) => p.key === "perm")!;
    expect(place.title).toBe("DOL's PERM line");
    expect(place.ahead).toEqual({ figure: formatInt(Math.round(own.perm.casesAhead)), words: "cases ahead of yours" });
    expect(place.behind ?? null).toEqual(own.perm.percentBehind === null ? null : { figure: `${own.perm.percentBehind}%`, words: "of DOL's line is behind you" });
    expect(place.lines).toEqual([roadEstimateLines(own, (d) => shortDate(d) ?? d, today).perm]);
    expect(place.source).toBe("Counted from DOL's case records on Oct 28, 2026.");
    // With no DOL number saved its status isn't known, and its filing day alone puts it in the same place.
    const unnumbered = home({ cases: [{ ...permCase, caseNumber: undefined, liveStatus: undefined }], corpus: CORPUS, today }).places!.find((p) => p.key === "perm")!;
    expect(unnumbered.months).toEqual(place.months);
    // The card prints the daily pace beside the months ahead, so the source line never says it a second time.
    expect(place.months?.length).toBeGreaterThan(0);
    expect(place.perDay).toBe(620);
  });

  it("gives a PERM at a request for information no place in a line it isn't in, and says what its date rests on", () => {
    const today = "2026-10-30";
    const asked: HomeCaseInput = { _id: "p", caseStatus: "eta9089", caseBasis: "employment", eta9089FilingDate: "2026-01-15", rfiEntries: [{ receivedDate: "2026-10-12" }] };
    const h = home({ cases: [asked], corpus: { ...CORPUS, rfiClock: TEST_RFI_CLOCK }, today });
    expect(h.nowWindow).toMatchObject({ likely: "2026-11-16" });
    const place = h.places!.find((p) => p.key === "perm")!;
    expect([place.ahead, place.behind, place.months]).toEqual([null, undefined, undefined]);
    expect(place.source).toMatch(/^The request for information saved on this case came on October 12, 2026,/);
    // Past its window there's no day, and the answer itself says what would bring one back.
    const late = home({ cases: [{ ...asked, rfiEntries: [{ receivedDate: "2026-07-12" }] }], corpus: { ...CORPUS, rfiClock: TEST_RFI_CLOCK }, today });
    expect(late.nowWindow).toBeNull();
    expect(late.nowLong).toMatchObject({ step: "perm" });
    expect(late.nowLine).toContain("Once the day it was answered is saved");
  });

  it("says what to add when a PERM can't be placed, and says so when DOL's line couldn't be read", () => {
    const noDate = home({ cases: [{ _id: "p", caseStatus: "eta9089", caseBasis: "employment" }], corpus: CORPUS });
    expect(noDate.places!.find((p) => p.key === "perm")).toMatchObject({
      ahead: null,
      lines: ["Add your PERM's filing date or DOL case number to the case, and this shows how many cases are ahead of yours."],
    });
    const unread = home({ cases: [{ _id: "p", caseStatus: "eta9089", caseBasis: "employment", eta9089FilingDate: "2026-01-15" }], corpus: null });
    expect(unread.places!.find((p) => p.key === "perm")!.lines).toEqual(["DOL's line couldn't be read just now."]);
  });

  it("places a filed PERM's priority date in the green card line: the people ahead and when the bulletin should reach it", () => {
    const line = { peopleAhead: { low: 41211, mid: 48000, high: 57893 }, perYear: 2800, fy: 2024 };
    const h = home({ plan: PLAN, line });
    const place = h.places!.find((p) => p.key === "line")!;
    expect(place.title).toBe("Visa availability, EB-2 India");
    expect(place.ahead).toEqual({ figure: "41,000 to 58,000", words: "people ahead of your priority date, families counted" });
    expect(place.lines).toEqual([
      "At the pace the visa bulletin has moved through December 2026, the Final Action date should reach your priority date in December 2028.",
    ]);
    expect(place.source).toBe("Counted from what USCIS and the State Department publish; the line got 2,800 green cards in fiscal 2024.");
    expect(lineAsk(I140_CASE)).toEqual({ pd: "2025-09-01", category: "EB2", country: "india" });
  });

  it("says what to add to place the person in the green card line", () => {
    const noCountry = home({ cases: [{ ...I140_CASE, countryOfBirth: undefined }], plan: PLAN });
    expect(noCountry.places!.find((p) => p.key === "line")).toMatchObject({
      ahead: null,
      lines: ["Add your country of birth to the case, and this shows whether your date is current."],
    });
    const recruiting = home({ cases: [{ _id: "r", caseStatus: "recruitment", caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdFilingDate: "2026-05-01", pwdDeterminationDate: "2026-10-01" }], plan: PLAN });
    expect(recruiting.places!.find((p) => p.key === "line")!.lines).toEqual([
      "Your priority date is the day your PERM is filed. Once that date is on your case, this shows whether your date is current.",
    ]);
    expect(lineAsk({ ...I140_CASE, countryOfBirth: undefined })).toBeNull();
    // A case that starts at its petition never waits on a PERM, and one with no category yet is asked for it.
    const line = (c: Partial<HomeCaseInput>) =>
      home({ cases: [{ _id: "p", ownRoad: true, caseStatus: "i140", greenCardPath: "consular", ...c } as HomeCaseInput], plan: PLAN }).places!.find((p) => p.key === "line")?.lines;
    expect(line({ caseBasis: "employment", ebCategory: "EB-2-NIW" })).toEqual([
      "Your priority date is the day your I-140 is filed. Once that date is on your case, this shows whether your date is current.",
    ]);
    expect(line({ caseBasis: "employment", ebCategory: "EB-5" })?.[0]).toContain("your I-526 is filed");
    expect(line({})).toEqual(["Add your green card category to the case, and this shows whether your date is current."]);
  });

  it("dates a national interest waiver's cutoff as an EB-2 PERM's with the same priority date: one line, one cutoff", () => {
    const place = (c: Partial<HomeCaseInput>) =>
      home({ cases: [{ ...I140_CASE, ...c } as HomeCaseInput], plan: PLAN, line: { peopleAhead: { low: 1000, mid: 1100, high: 1200 }, perYear: 2800, fy: 2026 } as never }).places!.find((p) => p.key === "line")!;
    const perm = place({});
    const niw = place({ ebCategory: "EB-2-NIW", eta9089FilingDate: undefined, i140FilingDate: "2025-09-01" });
    expect(perm.lines[0]).toMatch(/should reach your priority date/);
    expect(niw.lines).toEqual(perm.lines);
    expect(niw.ahead).toEqual(perm.ahead);
    expect(lineAsk({ ...I140_CASE, ebCategory: "EB-2-NIW", eta9089FilingDate: undefined, i140FilingDate: "2025-09-01" } as HomeCaseInput)).toEqual({ pd: "2025-09-01", category: "EB2", country: "india" });
  });

  it("says no estimate for an EB-1's cutoff, whose pace isn't counted, and never asks for its line", () => {
    const eb1 = { ...I140_CASE, ebCategory: "EB-1A", eta9089FilingDate: undefined, i140FilingDate: "2025-09-01" } as HomeCaseInput;
    expect(home({ cases: [eb1], plan: PLAN }).places!.find((p) => p.key === "line")!.lines[0]).toContain("We don't estimate yet when this category's cutoff reaches your date.");
    expect(lineAsk(eb1)).toBeNull();
  });

  /** An F2A case born in Mexico: its I-130 filed in March 2023 and approved, waiting on the family chart. */
  const F2A_CASE: HomeCaseInput = {
    _id: "cf2a",
    caseStatus: "i130",
    caseBasis: "family",
    familyCategory: "F2A",
    countryOfBirth: "MX",
    i130FilingDate: "2023-03-01",
    i130ApprovalDate: "2024-01-10",
  };
  /** The family charts' pace, made up: F2A Mexico's cutoff at Mar 1, 2022, moving 10 days a month. */
  const FAMILY = {
    month: "2026-12",
    pace: { "F2A|mexico": { latest: { kind: "date" as const, iso: "2022-03-01" }, movedDays: 120, spanMonths: 12, retrogressions: [] } },
  };
  const familyPlace = (c: HomeCaseInput, family: HomePlanFigures["family"] = FAMILY) =>
    home({ cases: [c], plan: { ...PLAN, family } }).places!.find((p) => p.key === "line");

  it("places a family case in its own family line: its category, its I-130's date, the family chart's pace", () => {
    const place = familyPlace(F2A_CASE)!;
    expect(place.title).toBe("Visa availability, F2A Mexico");
    expect(place.href).toBe("/visa-bulletin/categories/f2a-mexico");
    // A year past the cutoff at 10 days a month, from the December bulletin; never widened by the employment backtest.
    expect(place.lines).toEqual([
      "At the pace the visa bulletin's family dates have moved through December 2026, the Final Action date should reach your priority date in December 2029.",
      "That pace hasn't been tested against past family bulletins, so take the month as a rough guide.",
    ]);
    // Widened by the family lines' own test once it's there, with the test said beside it.
    const check = { 365: { readers: 2846, reached: 2670, typicalMissMonths: 7.7, withinQuarterShare: 0.266 } };
    expect(familyPlace(F2A_CASE, { ...FAMILY, check })!.lines).toEqual([
      "At the pace the visa bulletin's family dates have moved through December 2026, the Final Action date should reach your priority date from April 2029 to August 2030.",
      "Tested on 2,846 past bulletin readings: for a date about a year past the cutoff, this pace was typically 8 months off, and within a quarter of the real wait 1 time in 4.",
    ]);
    // USCIS publishes no family inventory to count the people ahead.
    expect(place.ahead).toBeNull();
    expect(lineAsk(F2A_CASE)).toBeNull();
    expect(familyPlace({ ...F2A_CASE, i130FilingDate: "2022-01-15" })!.lines).toEqual(["Your priority date is current in the December 2026 visa bulletin."]);
  });

  it("keeps an employment case's green card line as it was when the family figures come too", () => {
    const line = { peopleAhead: { low: 41000, mid: 48000, high: 58000 }, perYear: 2800, fy: 2024 };
    const withFamily = home({ plan: { ...PLAN, family: FAMILY }, line }).places!.find((p) => p.key === "line");
    expect(withFamily).toEqual(home({ plan: PLAN, line }).places!.find((p) => p.key === "line"));
    expect(withFamily!.href).not.toBe("/visa-bulletin/family");
  });

  it("says what a family case is missing to be placed, never an employment line or a guessed category", () => {
    expect(familyPlace({ ...F2A_CASE, familyCategory: undefined })).toMatchObject({
      title: "Visa availability",
      ahead: null,
      lines: ["Add your family category to the case, and this shows whether your date is current."],
    });
    expect(familyPlace({ ...F2A_CASE, i130FilingDate: undefined })!.lines).toEqual([
      "Your priority date is the day your I-130 is filed. Once that date is on your case, this shows whether your date is current.",
    ]);
    expect(familyPlace(F2A_CASE, null)!.lines).toEqual(["Visa availability couldn't be read just now."]);
    // An immediate relative never waits on the bulletin: no line to place them in.
    expect(familyPlace({ ...F2A_CASE, familyCategory: "IR" })).toBeUndefined();
  });
});

describe("each number against the usual for its form and step", () => {
  const receipt = (r: string, form: string, field?: string, caseId = "c140"): HomeReceiptInput => ({ receipt: r, form, watch: null, caseId, field });

  it("counts a PERM with no typed date from the day on DOL's record, a day before an evening filing's number", () => {
    const at = (extra: object) =>
      home({ cases: [{ _id: "p", caseStatus: "eta9089", caseBasis: "employment", caseNumber: "G-100-26015-000000", ...extra }], plan: PLAN }).numbers[0]!.compare;
    expect(at({ dolFiledOn: "2026-01-14" })).toMatch(/^329 days in/);
    expect(at({ dolFiledOn: "2026-01-14", eta9089FilingDate: "2026-01-10" })).toMatch(/^333 days in/);
    expect(at({})).toMatch(/^328 days in/);
  });

  it("puts a PERM's days beside what DOL's newest decisions had waited, dated", () => {
    const waiting = home({ cases: [{ _id: "p", caseStatus: "eta9089", caseBasis: "employment", caseNumber: "G-100-26015-000000", eta9089FilingDate: "2026-01-15" }], plan: PLAN });
    expect(waiting.numbers[0]!.compare).toBe(
      "328 days in, short of the 430 to 520 days that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited.",
    );
    const certified = home({ cases: [{ ...I140_CASE, caseNumber: "G-100-25244-000000" }], plan: PLAN });
    expect(certified.numbers[0]!.compare).toBe(
      "Decided in 353 days, quicker than the 430 to 520 days that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited.",
    );
  });

  it("puts an I-485's days beside USCIS's posted time, from the case's own filing day", () => {
    const pending: HomeCaseInput = { ...I140_CASE, caseStatus: "i485", i140FilingDate: "2026-01-10", i140ApprovalDate: "2026-02-01", i485FilingDate: "2026-06-01" };
    const h = home({ cases: [pending], receipts: [receipt(EXAMPLE_RECEIPTS[3], "I-485", "i485ReceiptNumber")], stepFigures: STEP_FIGURES });
    expect(h.numbers.find((n) => n.kind === "receipt")!.compare).toBe(
      "191 days in, inside the 6 to 10 months within which USCIS decides 8 in 10 employment-based I-485s (USCIS's posted time, Nov 20, 2026).",
    );
  });

  it("says an I-485 is past its usual time wherever the home's answer says it's taking longer than most", () => {
    const reports = { n: 1309, median: 60, p25: 40, p75: 90, p90: 400, windowDays: 365 } as unknown as NonNullable<StepFiguresPayload["steps"]["i485"]>["community"];
    const pending: HomeCaseInput = { ...I140_CASE, caseStatus: "i485", i140FilingDate: "2026-01-10", i140ApprovalDate: "2026-02-01", i485FilingDate: "2026-06-01" };
    const h = home({
      cases: [pending],
      receipts: [receipt(EXAMPLE_RECEIPTS[3], "I-485", "i485ReceiptNumber")],
      stepFigures: { ...STEP_FIGURES, steps: { ...STEP_FIGURES.steps, i485: { ...STEP_FIGURES.steps.i485!, community: reports } } },
    });
    const row = h.numbers.find((n) => n.kind === "receipt")!;
    expect(row.compare).toMatch(/^191 days in, past the 40 to 90 days this step usually takes, from 1,309 people's reported cases/);
    expect(row.brief).toEqual({ words: "191 days in, past the usual time", past: true });
  });

  it("puts an I-140's days beside USCIS's posted time for its kind", () => {
    const e21 = getI140ProcessingTime("EB-2")!.subtypes.find((s) => s.code === "E21")!;
    const h = home({ receipts: [receipt(EXAMPLE_ONLINE_RECEIPT, "I-140", "i140ReceiptNumber")] });
    expect(h.numbers.find((n) => n.kind === "receipt")!.compare).toBe(
      `85 days in, ${85 <= e21.months80 * 30.44 ? "inside" : "past"} the ${e21.months80} months within which USCIS decides 8 in 10 I-140s like yours (${e21.label.toLowerCase()}; USCIS's posted time, read ${longDate(PROCESSING_TIMES_AS_OF)}).`,
    );
  });

  it("counts a followed receipt's days from its block's received days", () => {
    const figures: Record<string, ReceiptFigures> = {
      [EXAMPLE_RECEIPTS[3]]: {
        receipt: EXAMPLE_RECEIPTS[3],
        form: "I-485",
        seen: null,
        reached: null,
        block: null,
        coverage: { every: true, received: { from: "2026-03-02", to: "2026-03-04" } },
      },
    };
    const h = buildGreenCardHome({ cases: [], receipts: [receipt(EXAMPLE_RECEIPTS[3], "I-485", undefined, "")], figures, alerts: [], stepFigures: STEP_FIGURES, today: TODAY })!;
    expect(h.numbers[0]!.compare).toBe(
      "280 to 282 days in, inside the 6 to 10 months within which USCIS decides 8 in 10 employment-based I-485s (USCIS's posted time, Nov 20, 2026).",
    );
  });

  it("reads a decision off the case before anyone has read the number, and says a usual time in whole days", () => {
    const permit: HomeCaseInput = { ...I140_CASE, caseStatus: "i485", i485FilingDate: "2026-03-02", eadFilingDate: "2026-03-02", eadApprovalDate: "2026-07-14" };
    const h = home({ cases: [permit], receipts: [receipt(EXAMPLE_RECEIPTS[3], "I-765", "eadReceiptNumber")], stepFigures: STEP_FIGURES });
    expect(h.numbers.find((n) => n.kind === "receipt")).toMatchObject({ status: "Approved", grp: "approved", since: "2026-07-14" });
    expect(compareLine({ days: [299, 299], decided: false }, { kind: "range", low: 176.552, high: 255.696, of: "it ran" })).toBe("299 days in, past the 177 to 256 days it ran.");
  });

  it("says nothing it can't place: a form with no usual time here, or a number with no day to count from", () => {
    const h = buildGreenCardHome({ cases: [], receipts: [receipt(EXAMPLE_RECEIPTS[2], "I-130", undefined, ""), receipt(EXAMPLE_RECEIPTS[3], "I-485", undefined, "")], figures: {}, alerts: [], stepFigures: STEP_FIGURES, today: TODAY })!;
    expect(h.numbers.map((n) => n.compare ?? null)).toEqual([null, null]);
  });
});

/** USCIS's posted time for the I-485, 6 to 10 months, posted Nov 20. */
const STEP_FIGURES: StepFiguresPayload = {
  steps: {
    i485: { official: { min: 6, max: 10, postedOn: "2026-11-20", where: "field offices" }, measured: null, community: null },
    ead: { official: null, measured: null, community: null },
  },
  unreadable: [],
};

/** A corpus rich enough to date a PERM filed in January 2026 (the caseStepEstimate tests' own). */
const CORPUS: AppCaseCorpus = {
  backlog: [
    { month: "2025-06", total: 14000, pending: 200, decided: 13800, decidedPct: 0.99, analystReview: 150 },
    { month: "2025-12", total: 18000, pending: 9000, decided: 9000, decidedPct: 0.5, analystReview: 8000 },
    { month: "2026-01", total: 17000, pending: 14000, decided: 3000, decidedPct: 0.18, analystReview: 13000 },
    { month: "2026-02", total: 16000, pending: 15000, decided: 1000, decidedPct: 0.06, analystReview: 14000 },
  ],
  estimator: {
    frontier: { analystQueueMonth: "2025-12", officialAvgDays: 336, asOf: "2026-10-28" },
    cohorts: [],
    frontierHistory: [],
    frontierAdvance: { rate: 1, fromMonth: "2025-06", toMonth: "2025-12", pointsUsed: 6, slowest: 0.5, fastest: 1.5 },
    disclosure: null,
  },
  decisionPace: { pace: 620, fast: 780, slow: 480, weekdayMean: 790, weekendMean: 210, weekdaysUsed: 20, daysUsed: 28 },
  sweepFinishedOn: "2026-10-28",
  stragglers: null,
  rangeCoverage: null,
  rfiClock: null,
  byDay: null,
  stageStats: null,
  pwdDay: null,
};

describe("the home's line under the step the person is at is the Monday email's", () => {
  /** The figures the app reads for a case, built as /api/step-estimates builds them, from the same documents. */
  const figuresFor = (c: Record<string, unknown>) => {
    const { reported, office } = stepFiguresRequestOf(c);
    const summary = <T extends ReportedSummary | PlaceSummary>(key: string) => parseSummary<T>(SUMMARY_BODIES[key] ?? null);
    return buildStepFigures({
      posted: parseUscisPosted(POSTED_JSON),
      sample: null,
      summary: reported ? summary<ReportedSummary>(reportedSummaryKey(reported)) : null,
      today: TODAY,
      office: office && reported ? { ...office, summary: summary<PlaceSummary>(reportedSummaryKey(reported, office.code)) } : null,
    });
  };

  it.each([
    ["an employment I-485", { caseBasis: "employment" }],
    ["a family I-485 at its field office", { caseBasis: "family", i485FieldOffice: "PHI" }],
  ])("says the same sentence for %s", (_name, fields) => {
    const c = { _id: "c1", _creationTime: 1, ownRoad: true, caseStatus: "i485", greenCardPath: "adjustment", i485FilingDate: "2026-07-15", ...fields } as unknown as HomeCaseInput;
    const home = homeForecast({ main: c, road: caseRoadView(c), stepFigures: figuresFor(c), today: TODAY });
    const [road] = digestRoadRowsOf([c] as never, new Set<string>(), TODAY);
    expect(home.nowLine).toMatch(/^Likely decided between /);
    expect(roadDecisionLine(figuresFor(c), road!.decision!, TODAY)).toBe(home.nowLine);
  });

  it("says the same sentence for a family road's pending I-130, from USCIS's posted time for its category", () => {
    const c = { _id: "c1", _creationTime: 1, ownRoad: true, caseBasis: "family", caseStatus: "i130", familyCategory: "IR", i130FilingDate: "2026-07-15" } as unknown as HomeCaseInput;
    const home = homeForecast({ main: c, road: caseRoadView(c), stepFigures: figuresFor(c), today: TODAY });
    const [road] = digestRoadRowsOf([c] as never, new Set<string>(), TODAY);
    expect(home.nowLine).toBe("By USCIS's posted time (as of Dec 1, 2026), 8 in 10 are decided by Dec 29, 2028 at the quickest office and by Oct 30, 2030 at the slowest.");
    expect(roadDecisionLine(figuresFor(c), road!.decision!, TODAY)).toBe(home.nowLine);
  });
});

describe("a line's sentence with no bulletin month read", () => {
  it("never prints an empty month", async () => {
    const src = (await import("node:fs")).readFileSync(`${process.cwd()}/src/lib/greenCard/forecast.ts`, "utf8");
    // Every sentence that names the bulletin's month guards it: no bare `${month}` inside a template.
    const bare = src.split("\n").filter((l) => /\$\{month\}/.test(l) && !/month \?/.test(l));
    expect(bare).toEqual([]);
  });
});
