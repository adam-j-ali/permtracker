import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  UPDATED_LINE,
  digestRoadRowsOf,
  digestRoadsOf,
  employerWeekLines,
  inquiryNowLine,
  roadDecisionLine,
  roadMovesThisWeek,
  roadNewsLines,
  withDecisionLine,
} from "./digestRoads";
import { caseRoadView, stepAt } from "./road/caseRoadView";
import { shortDate } from "./months";
import type { EmployerMove } from "../../src/lib/employerStages";
import { roadStepLines } from "../../src/lib/caseRoadView";
import { buildStepFigures } from "../../src/lib/caseStepFigures";
import type { EstimateCaseDates } from "../../src/lib/caseStepEstimates";
import { parseSummary, reportedSummaryKey, type PlaceSummary, type ReportedSummary } from "../../src/lib/reportedSummary";
import { stepFiguresRequestOf } from "../../src/lib/stepFiguresRequest";
import { parseUscisPosted } from "../../src/lib/uscisPosted";
import { POSTED_JSON, SUMMARY_BODIES } from "../../test-utils/step-figure-docs";

/**
 * The weekly email's roads for someone waiting on their own green card: one per road the account keeps, each with the
 * step it's on (the same label the case header shows), what moved on it this week, and its page.
 */

// A Monday: the week is Tuesday, December 8 to today.
const TODAY = "2026-12-14";

type Row = Record<string, unknown> & { _id: string; _creationTime: number; caseStatus: string };
const row = (id: string, at: number, fields: Record<string, unknown> = {}): Row => ({ _id: id, _creationTime: at, caseStatus: "i140", ...fields });

/** The person's own road: an I-140 filed in June and approved on Tuesday this week. */
const approvedThisWeek = row("mine", 1, {
  ownRoad: true,
  i140FilingDate: "2026-06-01",
  i140ReceiptNumber: "IOE0000000012",
  i140ApprovalDate: "2026-12-08",
});

const roads = (cases: Row[], updated: string[] = [], today = TODAY) => digestRoadsOf(cases as never, new Set(updated), today);

describe("roadMovesThisWeek: the road's own dates from this week, in plain words", () => {
  it("says each step dated this week, oldest first, with its weekday", () => {
    const c = { caseStatus: "i485", greenCardPath: "adjustment", i485FilingDate: "2026-12-09", i485BiometricsDate: "2026-12-14", eadApprovalDate: "2026-12-10" };
    expect(roadMovesThisWeek(c as never, TODAY)).toEqual([
      "I-485 filed on Wednesday, December 9.",
      "Work permit approved on Thursday, December 10.",
      "Biometrics on Monday, December 14.",
    ]);
  });

  it("leaves out a date from last Monday or before, and one still ahead", () => {
    const c = { caseStatus: "i485", greenCardPath: "adjustment", i485FilingDate: "2026-12-07", i485InterviewDate: "2026-12-15" };
    expect(roadMovesThisWeek(c as never, TODAY)).toEqual([]);
  });

  it("counts a notice from the agency as a move", () => {
    const c = { caseStatus: "i140", i140FilingDate: "2026-06-01", rfeEntries: [{ receivedDate: "2026-12-11" }] };
    expect(roadMovesThisWeek(c as never, TODAY)).toEqual(["RFE received on Friday, December 11."]);
  });
});

describe("digestRoadsOf: one road per green card the account keeps", () => {
  it("names a person's only road \"Your green card\", with its step and its page", () => {
    expect(roads([approvedThisWeek], ["mine"])).toEqual([
      {
        title: "Your green card",
        step: "Now: Visa availability",
        track: { states: ["done", "now", "ahead", "ahead"], next: "I-485 or consulate" },
        moves: ["I-140 approved on Tuesday, December 8."],
        href: "/cases/mine",
      },
    ]);
  });

  it("lists no moves on a case nothing updated this week, even with a date in the week", () => {
    expect(roads([approvedThisWeek])[0]!.moves).toEqual([]);
  });

  it("says the case was updated when an update brought no new date", () => {
    const quiet = row("mine", 1, { ownRoad: true, i140FilingDate: "2026-06-01" });
    expect(roads([quiet], ["mine"])[0]!.moves).toEqual([UPDATED_LINE]);
  });

  it("names a person's own roads by kind when they keep more than one, the road they picked first", () => {
    const family = row("family", 1, { caseStatus: "i130", caseBasis: "family", i130FilingDate: "2025-03-01" });
    const job = row("job", 2, { ownRoad: true, i140FilingDate: "2026-06-01" });
    expect(roads([family, job]).map((r) => r.title)).toEqual(["Your green card through a job", "Your green card through family"]);
  });

  it("names a family member's road by who it's for, after the person's own, a spouse before a child", () => {
    const child = row("child", 1, { householdRole: "child", i140FilingDate: "2026-06-01" });
    const spouse = row("spouse", 2, { householdRole: "spouse", i140FilingDate: "2026-06-01" });
    const mine = row("mine", 3, { i140FilingDate: "2026-06-01" });
    expect(roads([child, spouse, mine]).map((r) => r.title)).toEqual(["Your green card", "Your spouse's green card", "Your child's green card"]);
  });

  it("tells two children's roads apart by the name each case keeps", () => {
    const sam = row("sam", 1, { householdRole: "child", beneficiaryIdentifier: "Sam" });
    const lee = row("lee", 2, { householdRole: "child", beneficiaryIdentifier: "Lee" });
    expect(roads([sam, lee]).map((r) => r.title)).toEqual(["Your child's green card (Sam)", "Your child's green card (Lee)"]);
  });

  it("never reads the sample, a duplicate, someone else's H-1B case or a closed case as a road", () => {
    const cases = [
      row("sample", 1, { isSample: true }),
      row("duplicate", 2, { duplicateOf: "mine" }),
      row("h1b", 4, { caseType: "h1b" }),
      row("closed", 5, { caseStatus: "closed" }),
    ];
    expect(roads(cases, ["sample", "duplicate", "h1b", "closed"])).toEqual([]);
    expect(roads([...cases, approvedThisWeek]).map((r) => r.href)).toEqual(["/cases/mine"]);
  });

  it("tells the person's own H-1B after their roads, on the step the home shows, and alone when it's all they keep", () => {
    const visa = row("visa", 3, { ownVisa: true, caseType: "h1b", lcaCertificationDate: "2026-10-01", h1bFilingDate: "2026-12-01" });
    expect(roads([visa], ["visa"])).toEqual([
      { title: "Your H-1B", step: "Now: I-129 petition, filed December 1, 2026", moves: [UPDATED_LINE], href: "/cases/visa" },
    ]);
    expect(roads([approvedThisWeek, visa]).map((r) => r.title)).toEqual(["Your green card", "Your H-1B"]);
    // The sample's own H-1B is never told.
    expect(roads([{ ...visa, isSample: true }])).toEqual([]);
  });

  it("gives no step line to a road that stopped at a denial", () => {
    const denied = row("mine", 1, { ownRoad: true, i140FilingDate: "2026-06-01", i140DenialDate: "2026-12-09" });
    expect(roads([denied], ["mine"])[0]).toMatchObject({ step: null, moves: ["I-140 denied on Wednesday, December 9."] });
  });
});

describe("employerWeekLines: what DOL did this week with the cases of the employer on a road", () => {
  const move = (date: string, sentence: string, n: number, worked: string[] = [date]): EmployerMove => ({
    key: `${date}|${sentence}`,
    date,
    worked,
    slug: "acme-corp",
    name: "Acme Corp",
    sentence,
    tone: "good",
    n,
  });

  it("says each of this week's moves with the employer's name and the day DOL worked on it, newest first", () => {
    const lines = employerWeekLines(
      [move("2026-12-09", "DOL put 12 of its cases on hold", 12), move("2026-12-11", "DOL certified 44 of its cases", 44)],
      TODAY,
    );
    expect(lines).toEqual([
      "Acme Corp: DOL certified 44 of its cases, Friday, December 11.",
      "Acme Corp: DOL put 12 of its cases on hold, Wednesday, December 9.",
    ]);
  });

  it("leaves out a move from before the week, and says nothing when the employer had none", () => {
    expect(employerWeekLines([move("2026-12-07", "DOL certified 5 of its cases", 5)], TODAY)).toEqual([]);
    expect(employerWeekLines(undefined, TODAY)).toEqual([]);
  });

  it("gives at most three, the newest", () => {
    const many = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"].map((d) => move(d, `DOL certified 3 of its cases`, 3));
    const lines = employerWeekLines(many, TODAY);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/December 11/);
  });
});

describe("digestRoadRowsOf: each road with the DOL case number its employer is read by", () => {
  it("carries the road's case number beside the road digestRoadsOf gives, in the same order", () => {
    const mine = { ...approvedThisWeek, caseNumber: "G-100-26059-671463" };
    const spouse = row("spouse", 9, { householdRole: "spouse", eta9089FilingDate: "2025-01-01" });
    const rowsOut = digestRoadRowsOf([mine, spouse] as never, new Set<string>(), TODAY);
    expect(rowsOut.map((r) => r.caseNumber)).toEqual(["G-100-26059-671463", null]);
    expect(rowsOut.map(({ caseNumber: _n, ...r }) => r)).toEqual(digestRoadsOf([mine, spouse] as never, new Set<string>(), TODAY));
  });
});

describe("inquiryNowLine: the Monday email's ask-now note", () => {
  // USCIS's posting: a case received before the request date may ask (employment I-485s at all field offices).
  const posting = {
    published: "2026-12-01",
    newest: [{ form: "I-485", subtype: "131A", office: "FOD", requestDate: "2025-01-15", officeLabel: "All field offices" }],
  } as never;
  const waiting = { caseBasis: "employment", ebCategory: "EB-2", i485FieldOffice: "PHI", i485ReceiptDate: "2024-11-02" };

  it("says the person can ask once their receipt is past USCIS's cutoff, with where to ask", () => {
    const line = inquiryNowLine(waiting, posting, "2026-12-14");
    expect(line).toMatch(/^You can ask USCIS about your I-485 now/);
    expect(line).toContain("permtracker.app/tools/uscis-case-inquiry");
  });

  it("says nothing before the cutoff, once decided, or without the posting", () => {
    expect(inquiryNowLine({ ...waiting, i485ReceiptDate: "2026-06-01" }, posting, "2026-12-14")).toBeNull();
    expect(inquiryNowLine({ ...waiting, i485ApprovalDate: "2026-12-01" }, posting, "2026-12-14")).toBeNull();
    expect(inquiryNowLine(waiting, null, "2026-12-14")).toBeNull();
  });
});

describe("roadNewsLines: the week's notices that bear on a road", () => {
  const news = [
    { title: "Extension of the Designation of El Salvador for Temporary Protected Status", type: "Notice", date: "2026-12-10", url: "https://www.federalregister.gov/d/1" },
    { title: "Termination of the Designation of Lebanon for Temporary Protected Status", type: "Notice", date: "2026-12-11", url: "https://www.federalregister.gov/d/2" },
    { title: "Prevailing Wage Levels for the Temporary and Permanent Employment of Certain Foreign Workers", type: "Rule", date: "2026-12-09", url: "https://www.federalregister.gov/d/3" },
  ];

  it("gives a TPS road only its own country's notice", () => {
    const lines = roadNewsLines({ caseBasis: "tps", tpsCountry: "SV" }, news);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("El Salvador");
  });

  it("gives a road at the wage request the prevailing wage rule, and nothing to one past PERM", () => {
    expect(roadNewsLines({ caseBasis: "employment", pwdFilingDate: "2026-10-01" }, news)[0]).toContain("Prevailing Wage");
    expect(roadNewsLines({ caseBasis: "employment", i485FilingDate: "2026-01-01" }, news)).toEqual([]);
  });

  it("gives a road at the I-140 premium processing notices, and one at the I-485 adjustment notices", () => {
    const uscis = [
      { title: "Premium Processing Timeframe", type: "Proposed Rule", date: "2026-12-15", url: "https://www.federalregister.gov/d/3" },
      { title: "Adjustment of Status Interview Requirements", type: "Rule", date: "2026-12-12", url: "https://www.federalregister.gov/d/4" },
    ];
    const i140 = roadNewsLines({ caseBasis: "employment", eta9089CertificationDate: "2026-11-02", i140FilingDate: "2026-11-20" }, uscis);
    expect(i140).toHaveLength(1);
    expect(i140[0]).toContain("Premium Processing");
    const i485 = roadNewsLines({ caseBasis: "employment", i140ApprovalDate: "2026-03-01", i485FilingDate: "2026-06-01" }, uscis);
    expect(i485).toHaveLength(1);
    expect(i485[0]).toContain("Adjustment of Status");
    expect(roadNewsLines({ caseBasis: "employment", pwdFilingDate: "2026-10-01" }, uscis)).toEqual([]);
  });

  it("says nothing without news", () => {
    expect(roadNewsLines({ caseBasis: "tps", tpsCountry: "SV" }, [])).toEqual([]);
  });
});

describe("roadDecisionLine: when a road's pending USCIS step is likely decided, in the app's own sentence", () => {
  const POSTED = parseUscisPosted(POSTED_JSON);
  const summaryOf = <T extends ReportedSummary | PlaceSummary>(key: string) => parseSummary<T>(SUMMARY_BODIES[key] ?? null);
  /** The figures the app reads for a case, built as /api/step-estimates builds them, from the same documents. */
  const figuresFor = (c: Record<string, unknown>) => {
    const { reported, office } = stepFiguresRequestOf(c);
    return buildStepFigures({
      posted: POSTED,
      sample: null,
      summary: reported ? summaryOf<ReportedSummary>(reportedSummaryKey(reported)) : null,
      today: TODAY,
      office: office ? { ...office, summary: reported ? summaryOf<PlaceSummary>(reportedSummaryKey(reported, office.code)) : null } : null,
    });
  };
  /** The road's row, as the Monday email's query makes it, and its line from those figures. */
  const emailed = (c: Row) => {
    const [road] = digestRoadRowsOf([c] as never, new Set<string>(), TODAY);
    return { road: road!, line: road!.decision ? roadDecisionLine(figuresFor(c), road!.decision, TODAY) : null };
  };
  /** The line the home and the case page's road show under the step the case is on. */
  const onScreen = (c: Row) => {
    const now = stepAt(caseRoadView(c as never))!.id;
    return roadStepLines(figuresFor(c), c as unknown as EstimateCaseDates, (d) => shortDate(d) ?? d, TODAY)[now] ?? null;
  };

  const i485 = row("i485", 1, {
    ownRoad: true,
    caseBasis: "employment",
    caseStatus: "i485",
    greenCardPath: "adjustment",
    i140ApprovalDate: "2026-03-01",
    i485FilingDate: "2026-07-15",
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse(`${TODAY}T15:00:00Z`));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("names the same sentence and the same days as the case page's road (the home's: src/lib/greenCard/__tests__/forecast.test.ts)", () => {
    const { road, line } = emailed(i485);
    // The bulletin isn't read for the email, so the visa step stays under way beside the I-485 (never ticked unread).
    expect(road.step).toBe("Now: Visa availability and I-485");
    expect(line).toBe("Likely decided between Jul 10, 2027 and Oct 28, 2027, based on 37 people's reported cases, counted from your I-485 filing.");
    expect(line).toBe(onScreen(i485));
  });

  it("gives a premium I-140 premium processing's own clock, never USCIS's posted months", () => {
    const premium = row("premium", 1, {
      ownRoad: true,
      caseBasis: "employment",
      ebCategory: "EB-2",
      i140Category: "EB-2",
      eta9089CertificationDate: "2026-11-02",
      i140FilingDate: "2026-12-07",
      i140PremiumProcessing: true,
    });
    const { road, line } = emailed(premium);
    expect(road.step).toBe("Now: I-140");
    expect(line).toMatch(/^Likely decided by [A-Z][a-z]{2} \d{1,2}, 2026\. Under premium processing, USCIS decides within 15 business days of filing, unless USCIS requests further evidence\.$/);
    expect(line).not.toMatch(/posted|people's/);
    expect(line).toBe(onScreen(premium));
  });

  it("says nothing while a request for evidence waits for its answer, and dates the step again from the answer", () => {
    const waiting = { ...i485, rfeEntries: [{ form: "I-485", receivedDate: "2026-11-02" }] };
    expect(emailed(waiting).road.decision).toBeDefined();
    expect(emailed(waiting).line).toBeNull();
    expect(onScreen(waiting)).toBeNull();
    const answered = { ...i485, rfeEntries: [{ form: "I-485", receivedDate: "2026-11-02", responseSubmittedDate: "2026-12-01" }] };
    expect(emailed(answered).line).toMatch(/approved after answering a request for evidence, counted from your answer\.$/);
    expect(emailed(answered).line).toBe(onScreen(answered));
  });

  it("says nothing once the step is decided: the road carries no case to date", () => {
    const decided = { ...i485, i485ApprovalDate: "2026-12-10" };
    const { road, line } = emailed(decided);
    expect(road.decision).toBeUndefined();
    expect(line).toBeNull();
  });

  it("dates a family I-485 from family cases' reports, and its office's family cases, never employment ones", () => {
    const family = { ...i485, caseBasis: "family" };
    expect(emailed(family).line).toBe("Likely decided between Mar 22, 2027 and Jun 20, 2027, based on 21 people's reported cases, counted from your I-485 filing.");
    const atPhiladelphia = { ...family, i485FieldOffice: "PHI" };
    expect(emailed(atPhiladelphia).line).toBe(
      "A decision is likely any day now, and by Apr 1, 2027, based on 9 people's reported cases at Philadelphia.",
    );
    expect(emailed(atPhiladelphia).line).toBe(onScreen(atPhiladelphia));
  });

  it("dates a family road's pending I-130 by USCIS's posted time for its own category, as the case page does", () => {
    const i130 = row("i130", 1, { ownRoad: true, caseBasis: "family", caseStatus: "i130", familyCategory: "IR", i130FilingDate: "2026-07-15" });
    const { road, line } = emailed(i130);
    expect(road.step).toBe("Now: I-130");
    // 29.5 and 51.5 months (field offices, the National Benefits Center) of 30.44 days from Jul 15 2026.
    expect(line).toBe("By USCIS's posted time (as of Dec 1, 2026), 8 in 10 are decided by Dec 29, 2028 at the quickest office and by Oct 30, 2030 at the slowest.");
    expect(line).toBe(onScreen(i130));
    // Without its category the two kinds' times differ too much to name one.
    expect(emailed({ ...i130, familyCategory: undefined }).line).toBeNull();
  });

  it("dates a regular EB-1A I-140 by USCIS's posted time for its kind, as the case page does", () => {
    const eb1a = row("eb1a", 1, { ownRoad: true, caseBasis: "employment", ebCategory: "EB-1A", i140FilingDate: "2026-07-15" });
    expect(emailed(eb1a).line).toBe("By USCIS's posted time (as of Dec 1, 2026), 8 in 10 are decided by Jul 15, 2029.");
    expect(emailed(eb1a).line).toBe(onScreen(eb1a));
  });

  it("leaves the line out when the figures couldn't be read, and keeps the road's other notes", () => {
    const { road } = emailed(i485);
    expect(roadDecisionLine(null, road.decision!, TODAY)).toBeNull();
    const noted = { title: "Your green card", step: "Now: I-485", moves: [], href: "/cases/x", notes: ["New this week: a notice."] };
    expect(withDecisionLine(noted, null)).toEqual(noted);
    expect(withDecisionLine(noted, "Likely decided by Jan 4, 2027.").notes).toEqual(["Likely decided by Jan 4, 2027.", "New this week: a notice."]);
  });

  it("never hands the case to the email: digestRoadsOf's roads carry no decision", () => {
    expect(digestRoadsOf([i485] as never, new Set<string>(), TODAY)[0]).not.toHaveProperty("decision");
  });
});

describe("stepFiguresRequestOf: which people's reports and office date a saved case, as the route answers its page", () => {
  it("reads family reports for a family case, none for a basis no reports are held for, employment's otherwise", () => {
    expect(stepFiguresRequestOf({ caseBasis: "family" }).reported).toBe("family");
    expect(stepFiguresRequestOf({ caseBasis: "employment" }).reported).toBe("employment");
    expect(stepFiguresRequestOf({}).reported).toBe("employment");
    expect(stepFiguresRequestOf({ caseBasis: "asylum" }).reported).toBeNull();
    expect(stepFiguresRequestOf({ caseBasis: "tps" }).reported).toBeNull();
  });

  it("brings a field office only by a code the office list knows", () => {
    expect(stepFiguresRequestOf({ i485FieldOffice: " phi " }).office).toEqual({ code: "PHI", name: "Philadelphia" });
    expect(stepFiguresRequestOf({ i485FieldOffice: "ZZZ" }).office).toBeNull();
    expect(stepFiguresRequestOf({ i485FieldOffice: "Philadelphia" }).office).toBeNull();
  });
});
