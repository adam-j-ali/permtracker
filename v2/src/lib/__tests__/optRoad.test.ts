import { describe, expect, it } from "vitest";

import { capGapLines, capGapOf, capGapWeekLines, firstOptDays, optClock, optClockLines, optWeekLines } from "@convex/lib/optRoad";
import { digestRoadsOf } from "@convex/lib/digestRoads";
import { mapToValidatorFormat, validateCase } from "@convex/lib/perm";
import { withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { reconcileCase } from "@convex/lib/receiptReconcile";
import { caseRoadView, nowStepLabel, optStepStates } from "@convex/lib/road/caseRoadView";
import { OPT_ROAD } from "@convex/lib/road/steps";
import { classifyRoadNumber, ownRoadOfForm, picksFiledAs } from "@convex/lib/roadNumbers";
import { switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { bestWindow, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { optPostedTime } from "@/lib/caseStepFigures";
import { myCaseRoad } from "@/lib/myCase/road";
import type { UscisPosted } from "@/lib/uscisPosted";

// An F-1 student's OPT: the I-765, its decision, the card, the first job, the OPT period. Too few unemployment days
// counted tells someone they have days left when their status is at risk, so every count here is checked against a
// separate count (Python's date arithmetic, SEVIS's method: each day from the card's first without a job, both ends
// counted), never against the code under test.
const opt = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "opt" as const, ...fields });
const states = (fields: Record<string, unknown> = {}) => OPT_ROAD.map((s) => optStepStates(opt(fields))[s.id]);
const day = (d: string) => d;
const card = { optCategory: "c3b", optStartDate: "2026-06-01", optEndDate: "2027-05-31" };

describe("the unemployment clock (8 CFR 214.2(f)(10)(ii)(E), SEVIS's count)", () => {
  it("counts every day from the card's first without a job, today included", () => {
    expect(optClock(card, "2026-06-30")).toMatchObject({ used: 30, left: 60, limit: 90 });
    expect(optClock({ ...card, optEmploymentStartDate: "2026-07-15" }, "2026-12-14")).toMatchObject({ used: 44, left: 46, workingNow: true, lastDay: null });
  });

  it("counts again from the day after the newest job ended, and names the day the limit comes", () => {
    const between = { ...card, optEmploymentStartDate: "2026-07-15", optEmploymentEndDate: "2026-11-30" };
    expect(optClock(between, "2026-12-14")).toMatchObject({ used: 58, left: 32, lastDay: "2027-01-15" });
    expect(optClockLines(between, "2026-12-14", day)).toEqual([
      "You've used 58 of your 90 unemployment days, so 32 days are left.",
      "Without a job from today, you reach 90 on 2027-01-15.",
      "Your OPT ends 2027-05-31.",
    ]);
  });

  it("adds the days counted earlier, and stops counting at the card's last day", () => {
    expect(optClock({ ...card, optUnemploymentDaysBefore: "5" }, "2026-06-30")?.used).toBe(35);
    expect(optClock({ optStartDate: "2026-01-01", optEndDate: "2026-01-31" }, "2026-12-14")).toMatchObject({ used: 31 });
    expect(optClock(card, "2026-05-15")).toMatchObject({ used: 0, left: 90 });
  });

  it("says plainly when the count is past the limit", () => {
    const k = optClock({ optStartDate: "2026-01-01" }, "2026-04-10");
    expect(k).toMatchObject({ used: 100, over: true, firstDayOver: "2026-04-01" });
    expect(optClockLines({ optStartDate: "2026-01-01" }, "2026-04-10", day)[0]).toMatch(/^You've used 100 days without a job, past the 90 the rule allows\./);
  });

  it("gives a STEM extension 150 in all, the first OPT's days included, and says 'at most' until they're added", () => {
    const stem = { optCategory: "c3c", optStartDate: "2027-06-01", optEndDate: "2029-05-31" };
    expect(optClock({ ...stem, optUnemploymentDaysBefore: "40" }, "2027-06-10")).toMatchObject({ limit: 150, used: 50, left: 100, partial: false });
    expect(optClock(stem, "2027-06-10")).toMatchObject({ limit: 150, used: 10, left: 140, partial: true });
    expect(optClockLines(stem, "2027-06-10", day).slice(0, 2)).toEqual([
      "You've used 10 days without a job on your STEM extension, so at most 140 days are left of the 150.",
      "Add the days you used on post-completion OPT: they count toward the 150.",
    ]);
  });

  it("puts the days used and left and the end in the Monday email while the OPT runs", () => {
    const working = { ...card, optEmploymentStartDate: "2026-07-15" };
    expect(optWeekLines(working, "2026-12-14", day)).toEqual(["44 of your 90 unemployment days used, 46 days left. Your OPT ends 2027-05-31."]);
    expect(optWeekLines(card, "2026-05-04", day)).toEqual(["Your OPT starts 2026-06-01."]);
    expect(optWeekLines(card, "2026-05-03", day)).toEqual([]);
    expect(optWeekLines(card, "2027-06-01", day)).toEqual([]);
  });
});

describe("the cap-gap with the person's own H-1B", () => {
  const visa = { h1bFilingDate: "2027-04-05", h1bStartDate: "2027-10-01" };

  it("runs to April 1 of the H-1B's fiscal year while the petition is pending, and to its start once approved", () => {
    expect(capGapOf(opt(card), visa, "2027-05-01")).toEqual({ filed: "2027-04-05", optEnds: "2027-05-31", until: "2028-04-01", approved: false });
    expect(capGapOf(opt(card), { ...visa, h1bApprovalDate: "2027-06-15" }, "2027-07-01")).toMatchObject({ until: "2027-10-01", approved: true });
  });

  it("is no day at all once USCIS denies the petition, when it was filed after the OPT ended, or with no gap", () => {
    expect(capGapOf(opt(card), { ...visa, h1bDenialDate: "2027-06-15" }, "2027-07-01")).toBeNull();
    expect(capGapOf(opt(card), { ...visa, h1bFilingDate: "2027-06-01" }, "2027-06-02")).toBeNull();
    expect(capGapOf(opt({ ...card, optEndDate: "2027-12-31" }), visa, "2027-05-01")).toBeNull();
    expect(capGapOf(opt(card), { h1bFilingDate: "2027-04-05" }, "2027-05-01")).toBeNull();
    expect(capGapOf(opt(card), visa, "2028-04-02")).toBeNull();
    expect(capGapOf(opt(card), null, "2027-05-01")).toBeNull();
  });

  it("says it depends on the petition asking for a change of status, on the page and in the Monday email", () => {
    for (const v of [visa, { ...visa, h1bApprovalDate: "2027-06-15" }]) {
      const g = capGapOf(opt(card), v, "2027-06-20")!;
      expect(capGapLines(g, day)[0]).toMatch(/If it asked to change your status/);
      expect(capGapWeekLines(opt(card), v, "2027-06-20", day)[0]).toMatch(/^If your H-1B petition asked to change your status/);
    }
    // The email keeps saying it after the card's last day, while the cap-gap runs.
    expect(digestRoadsOf([{ _id: "a", _creationTime: 1, ...opt(card), ownRoad: true } as never, { _id: "b", _creationTime: 2, caseType: "h1b", ownVisa: true, ...visa } as never], new Set(), "2027-06-20")[0]?.notes).toEqual([
      expect.stringContaining("the cap-gap carries your OPT to Saturday, April 1"),
    ]);
  });

  it("never reads the person's own H-1B on a spouse's OPT", () => {
    const rows = digestRoadsOf([{ _id: "a", _creationTime: 1, ...opt(card), householdRole: "spouse" } as never, { _id: "b", _creationTime: 2, caseType: "h1b", ownVisa: true, ...visa } as never], new Set(), "2027-04-20");
    expect(JSON.stringify(rows)).not.toContain("cap-gap");
  });
});

describe("the first OPT's days, for a STEM extension", () => {
  const stem = { caseBasis: "opt", optCategory: "c3c", optStartDate: "2027-06-01", optEndDate: "2029-05-31" };

  it("counts them on the person's own first OPT case, through its end", () => {
    // 44 days before a job that lasted, and 44 plus the 31 of May 2027 after one that ended April 30.
    expect(firstOptDays(stem, [opt({ ...card, optEmploymentStartDate: "2026-07-15" })])?.used).toBe(44);
    expect(firstOptDays(stem, [opt({ ...card, optEmploymentStartDate: "2026-07-15", optEmploymentEndDate: "2027-04-30" })])?.used).toBe(75);
  });

  it("reads no other case: not a denied OPT, a later one, another STEM extension, or a road that isn't OPT", () => {
    for (const other of [opt({ ...card, optDenialDate: "2026-05-01" }), opt({ ...card, optStartDate: "2028-01-01" }), stem, { ...card, caseBasis: "family" }]) {
      expect(firstOptDays(stem, [other])).toBeNull();
    }
    expect(firstOptDays(opt(card), [opt(card)])).toBeNull();
  });
});

describe("the OPT road's steps", () => {
  it("is the I-765, its decision, the card, the first job, then the OPT period", () => {
    expect(caseRoadView(opt()).map((s) => s.id)).toEqual(["optFiled", "optDecision", "optCard", "optJob", "optPeriod"]);
    expect(states({ optReceiptNumber: "IOE0000000002" })).toEqual(["done", "now", "ahead", "ahead", "ahead"]);
    expect(states({ optFilingDate: "2026-03-01", optApprovalDate: "2026-05-01" })).toEqual(["done", "done", "now", "ahead", "ahead"]);
  });

  it("runs the job and the period side by side until the first day of work, the days counting either way", () => {
    expect(states({ optFilingDate: "2026-03-01", ...card })).toEqual(["done", "done", "done", "now", "now"]);
    expect(nowStepLabel(opt({ optFilingDate: "2026-03-01", ...card }))).toBe("Now: First job");
    expect(states({ optFilingDate: "2026-03-01", ...card, optEmploymentStartDate: "2026-07-15" })).toEqual(["done", "done", "done", "done", "now"]);
  });

  it("stops at the decision on a denial", () => {
    expect(states({ optFilingDate: "2026-03-01", optDenialDate: "2026-05-01" })).toEqual(["done", "stopped", "ahead", "ahead", "ahead"]);
    expect(nowStepLabel(opt({ optFilingDate: "2026-03-01", optDenialDate: "2026-05-01" }))).toBe("OPT denied");
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { optFilingDate: "2026-03-01", ...card };
    expect(myCaseRoad(opt(fields)).steps.map((s) => s.state)).toEqual(states(fields));
  });
});

describe("the I-765's estimate", () => {
  // Shaped as USCIS's December 9 2026 posting: the (c)(3) row at 6 months, and DACA's (c)(33) with a note.
  const posted: UscisPosted = {
    published: "2026-12-09",
    postings: ["2026-12-09"],
    longestGapDays: 40,
    project: "",
    series: [],
    newest: [
      { form: "I-765", subtype: "147-C33", office: "SCD", posted: null, postedText: "See notes", requestDate: null, label: "Based on an approved, concurrently filed, I-821D [(c)(33)]", officeLabel: "Service Center Operations (SCOPS)" },
      { form: "I-765", subtype: "147-C3", office: "SCD", posted: 6, postedText: null, requestDate: null, label: "Based on a request by a qualified F-1 academic student [(c)(3)]", officeLabel: "Service Center Operations (SCOPS)" },
    ],
  };
  const none = { official: null, measured: null, community: null };
  const steps = { i485: none, ead: none, i821: none, tpsEad: none, i140: none, i821d: none, dacaEad: none, n400: none, o1: none, opt: none };
  const figures = { steps, opt: optPostedTime(posted, "2026-12-13"), unreadable: [] } as StepFiguresPayload;

  it("reads the (c)(3) row, never DACA's (c)(33)", () => {
    expect(figures.opt?.min).toBe(6);
  });

  it("dates the decision from the filing, and not once it's decided or the card is in", () => {
    // 6 months of 30.44 days: 183 days after the filing.
    expect(bestWindow("opt", figures, { optFilingDate: "2026-03-01" }, "2026-12-14")).toMatchObject({ from: "2026-08-31", to: "2026-08-31", basis: "posted" });
    expect(bestWindow("opt", figures, { optFilingDate: "2026-03-01", optApprovalDate: "2026-05-01" }, "2026-12-14")).toBeNull();
    expect(bestWindow("opt", figures, { optFilingDate: "2026-03-01", optStartDate: "2026-06-01" }, "2026-12-14")).toBeNull();
  });
});

describe("an OPT receipt", () => {
  it("lands on the OPT road when picked as OPT, and an I-765 alone stays the green card's work permit", () => {
    expect(classifyRoadNumber("IOE0000000002", "I-765 OPT")).toEqual({ kind: "receipt", field: "optReceiptNumber", value: "IOE0000000002", form: "I-765 OPT" });
    expect(classifyRoadNumber("IOE0000000002", "I-765")).toMatchObject({ kind: "receipt", field: "eadReceiptNumber" });
    expect(ownRoadOfForm("I-765 OPT")).toBe("opt");
    expect(ownRoadOfForm("I-765")).toBeNull();
    // A receipt our records know only as an I-765 is asked about: the green card's work permit or OPT.
    expect(picksFiledAs("I-765")).toEqual(["I-765", "I-765 OPT", "I-765 H-4"]);
  });

  it("takes USCIS's received day as an I-765, and is flagged, never moved, when USCIS files it as another form", () => {
    const fact = { receipt: "IOE0000000002", form: "I-765", status: "Case Was Received", receivedOn: "2026-03-01", checkedAt: 1 };
    const r = reconcileCase(opt({ optReceiptNumber: "IOE0000000002" }), fact, { correct: true });
    expect(r.patch).toMatchObject({ optFilingDate: "2026-03-01" });
    expect(r.notices.map((n) => n.title)).toEqual(["I-765 dates filled in"]);
    const other = reconcileCase(opt({ optReceiptNumber: "IOE0000000002" }), { ...fact, form: "I-485" }, { correct: true });
    expect(other.patch).not.toHaveProperty("i485ReceiptNumber");
    expect(other.notices.map((n) => n.title)).toEqual(["Check this receipt number"]);
  });
});

describe("an OPT case's privacy and its saves", () => {
  it("never reaches the assistant: its fields and that it's an OPT case are left out", () => {
    expect(withoutPersonalOnlyDetails({ caseBasis: "opt", optReceiptNumber: "IOE0000000002", optUnemploymentDaysBefore: "12", employerName: "Acme" })).toEqual({ employerName: "Acme" });
  });

  it("keeps nothing while OPT_ROAD is off, and takes a clear", () => {
    const off = { tps: true, daca: true, n400: true, o1: true, opt: false };
    expect(switchedDetailsRefused({ optStartDate: "2026-06-01" }, off)[0]).toMatch(/^\[V-OPT-01\] opt:/);
    expect(switchedDetailsRefused({ caseBasis: "opt" }, off)).toHaveLength(1);
    expect(switchedDetailsRefused({ optStartDate: null, optReceiptNumber: "" }, off)).toEqual([]);
  });

  it("refuses work before the card's first day, a card not yet received, and days counted earlier past 150", () => {
    const codes = (extra: Record<string, unknown>) =>
      validateCase(mapToValidatorFormat({ caseBasis: "opt", optFilingDate: "2026-03-01", optApprovalDate: "2026-05-01", ...extra } as never), { today: "2026-12-14" }).errors.map((e) => e.ruleId);
    expect(codes({ optStartDate: "2026-06-01", optEmploymentStartDate: "2026-05-20" })).toContain("V-OPT-04");
    expect(codes({ optCardReceivedDate: "2027-01-05" })).toContain("V-DT-02");
    expect(codes({ optUnemploymentDaysBefore: "151" })).toContain("V-OPT-07");
    expect(codes({ optUnemploymentDaysBefore: "twelve" })).toContain("V-OPT-07");
    expect(codes({ optCategory: "c3b", optStartDate: "2026-06-01", optEndDate: "2027-05-31", optEmploymentStartDate: "2026-07-15", optUnemploymentDaysBefore: "0" })).toEqual([]);
  });
});
