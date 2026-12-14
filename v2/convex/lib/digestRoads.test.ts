import { describe, expect, it } from "vitest";

import { UPDATED_LINE, digestRoadsOf, roadMovesThisWeek } from "./digestRoads";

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

  it("never reads the sample, a duplicate, the person's own H-1B, an H-1B case or a closed case as a road", () => {
    const cases = [
      row("sample", 1, { isSample: true }),
      row("duplicate", 2, { duplicateOf: "mine" }),
      row("visa", 3, { ownVisa: true }),
      row("h1b", 4, { caseType: "h1b" }),
      row("closed", 5, { caseStatus: "closed" }),
    ];
    expect(roads(cases, ["sample", "duplicate", "visa", "h1b", "closed"])).toEqual([]);
    expect(roads([...cases, approvedThisWeek]).map((r) => r.href)).toEqual(["/cases/mine"]);
  });

  it("gives no step line to a road that stopped at a denial", () => {
    const denied = row("mine", 1, { ownRoad: true, i140FilingDate: "2026-06-01", i140DenialDate: "2026-12-09" });
    expect(roads([denied], ["mine"])[0]).toMatchObject({ step: null, moves: ["I-140 denied on Wednesday, December 9."] });
  });
});
