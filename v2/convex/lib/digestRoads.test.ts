import { describe, expect, it } from "vitest";

import { UPDATED_LINE, digestRoadRowsOf, digestRoadsOf, employerWeekLines, inquiryNowLine, roadMovesThisWeek, roadNewsLines } from "./digestRoads";
import type { EmployerMove } from "../../src/lib/employerStages";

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
      { title: "Your green card", step: "Now: Green card line", moves: ["I-140 approved on Tuesday, December 8."], href: "/cases/mine" },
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
