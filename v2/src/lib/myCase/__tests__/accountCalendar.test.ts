import { describe, expect, it } from "vitest";
import { accountCalendar, byDay } from "../accountCalendar";
import { ownVisaTimeline, seasonalTimeline } from "../timeline";
import { calendarCaseRow } from "@convex/lib/caseDates";

const TODAY = "2026-12-22";
const at = (n: number) => ({ _creationTime: n });
const PERM = { ...at(1), _id: "perm", ownRoad: true, ownCase: true, caseBasis: "employment", caseStatus: "eta9089", eta9089FilingDate: "2026-04-14", rfiEntries: [{ responseDueDate: "2027-01-05" }] };
const K1 = { ...at(2), _id: "k1", ownCase: true, caseBasis: "k1", caseStatus: "i485", k1FilingDate: "2025-10-01", k1ApprovalDate: "2026-06-01", k1EntryDate: "2026-12-01" };
const ASYLUM = { ...at(3), _id: "asylum", ownCase: true, caseBasis: "asylum", caseStatus: "i485", i589FilingDate: "2026-07-28" };
const H1B = { ...at(4), _id: "h1b", ownCase: true, ownVisa: true, caseType: "h1b", caseStatus: "pwd", h1bFilingDate: "2026-02-01", h1bApprovalDate: "2026-03-01", h1bStartDate: "2026-03-01", h1bEndDate: "2027-09-30" };
const CHILD = { ...at(5), _id: "child", householdRole: "child", caseBasis: "employment", caseStatus: "i485", i485FilingDate: "2026-08-01", i485InterviewDate: "2027-01-15" };
const CASES = [PERM, K1, ASYLUM, H1B, CHILD];
const asylumDay = [{ id: "asylum", employerName: "", beneficiaryIdentifier: "", caseStatus: "i485", progressStatus: "working", roadDays: [{ type: "asylum_work_permit_opens", date: "2026-12-25" }] }];

const seen = (rows: { caseId: string; date: string; words: string }[]) => rows.map((r) => [r.caseId, r.date, r.words]);

describe("every live case of the account on one calendar", () => {
  it("puts each case's days ahead in one list by day, each naming its case", () => {
    const { ahead } = accountCalendar(CASES, asylumDay as never, TODAY);
    expect(seen(ahead)).toEqual([
      ["asylum", "2026-12-25", "Asylum clock day 150"],
      ["perm", "2027-01-05", "Your employer has to answer DOL's request for information"],
      ["child", "2027-01-15", "I-485: interview"],
      ["k1", "2027-02-28", "Marry by"],
      ["h1b", "2027-09-30", "H-1B status ends"],
    ]);
    expect(ahead.map((r) => r.of?.title)).toEqual([
      "Your asylum case", "Your green card through a job", "Your child's case", "Your K-1 fiancé(e) visa", "Your H-1B",
    ]);
  });

  it("names the day to marry by once, and never offers it to a calendar outside the app", () => {
    const row = calendarCaseRow({ ...K1, _id: "k1" } as never);
    const days = accountCalendar([K1], [row as never], TODAY).ahead.filter((d) => d.date === "2027-02-28");
    expect(seen(days)).toEqual([["k1", "2027-02-28", "Marry by"]]);
    expect(days[0]!.exportable).toBe(false);
  });

  it("lists what happened on every case, newest first", () => {
    const { past } = accountCalendar(CASES, [], TODAY);
    expect(new Set(past.map((r) => r.caseId))).toEqual(new Set(["perm", "k1", "asylum", "h1b", "child"]));
    expect(past.map((r) => r.date)).toEqual(past.map((r) => r.date).toSorted().reverse());
  });

  it("leaves out the sample, a duplicate and a closed case, and names nothing when one case is left", () => {
    const rest = [{ ...K1, isSample: true }, { ...CHILD, duplicateOf: "perm" }, { ...ASYLUM, caseStatus: "closed" }];
    const got = accountCalendar([PERM, ...rest], asylumDay as never, TODAY);
    expect(got.cases.map((c) => c.row._id)).toEqual(["perm"]);
    expect([...got.ahead, ...got.past].every((r) => r.caseId === "perm" && r.of === null)).toBe(true);
  });

  it("keeps one kind of day on two cases as two rows", () => {
    const { ahead } = accountCalendar([CHILD, { ...CHILD, ...at(6), _id: "child2" }], [], TODAY);
    expect(ahead.map((r) => r.caseId)).toEqual(["child", "child2"]);
    expect(new Set(ahead.map((r) => r.key)).size).toBe(2);
  });

  it("puts a case's dates on one day together, each still in its own words, and never two cases' or a deadline's", () => {
    const filed = { ...at(1), _id: "own", caseBasis: "employment", caseStatus: "i485", i485FilingDate: "2026-03-02", eadFilingDate: "2026-03-02", apFilingDate: "2026-03-02" };
    const spouse = { ...at(2), _id: "sp", householdRole: "spouse", caseBasis: "employment", caseStatus: "i485", i485FilingDate: "2026-03-02" };
    const past = byDay(accountCalendar([filed, spouse], [], TODAY).past);
    expect(seen(past)).toEqual([
      ["own", "2026-03-02", "I-485: filed, work permit filed, travel document filed"],
      ["sp", "2026-03-02", "I-485: filed"],
    ]);
    expect(past[0]!.all).toEqual(["I-485: filed", "I-485: work permit filed", "I-485: travel document filed"]);
    const day = { caseId: "a", date: "2027-01-05", exportable: true, of: null };
    const due = byDay([{ ...day, key: "1", words: "Answer it", due: true }, { ...day, key: "2", words: "I-485: interview", due: false }]);
    expect(due.map((d) => [d.words, d.due])).toEqual([["Answer it", true], ["I-485: interview", false]]);
  });

  it("says a day the road and the calendar both hold once", () => {
    const opt = { ...at(1), _id: "opt", ownCase: true, caseBasis: "opt", caseStatus: "i485", optStartDate: "2026-06-01", optEndDate: "2027-05-31" };
    const row = { id: "opt", employerName: "", beneficiaryIdentifier: "", caseStatus: "i485", progressStatus: "working", caseBasis: "opt", optCategory: "c3b", optStartDate: "2026-06-01", optEndDate: "2027-05-31", optApprovalDate: "2026-05-20" };
    const { ahead } = accountCalendar([opt], [row] as never, TODAY);
    expect(ahead.filter((r) => r.date === "2027-05-31")).toHaveLength(1);
  });

  it("a day to marry by is still ahead on the day itself, and once missed it never reads as something that happened", () => {
    expect(accountCalendar([K1], [], "2027-02-28").ahead.map((r) => r.words)).toContain("Marry by");
    const after = accountCalendar([K1], [], "2027-03-01");
    expect([...after.ahead, ...after.past].map((r) => r.words)).not.toContain("Marry by");
  });
});

describe("a season's own case by date", () => {
  it("runs the certification and the petition from filed to decided", () => {
    const t = seasonalTimeline({ h2ApplicationDate: "2026-10-01", h2CertificationDate: "2026-11-05", h2PetitionFilingDate: "2026-11-20" }, TODAY);
    expect(t.events.map((e) => [e.label, e.step, e.date])).toEqual([
      ["Filed", "Labor certification", "2026-10-01"], ["Certified", "Labor certification", "2026-11-05"], ["Filed", "Petition", "2026-11-20"],
    ]);
    expect(t.rows.map((r) => r.bar)).toEqual([{ start: "2026-10-01", end: "2026-11-05", open: false }, { start: "2026-11-20", end: TODAY, open: true }]);
    expect(ownVisaTimeline(H1B, TODAY).events.length).toBeGreaterThan(0);
  });
});

describe("a case a firm shares, on the account's calendar", () => {
  const SHARED = {
    linkId: "link1", title: "Acme Corp", sharedBy: "Dana Lee", acceptedAt: 9,
    case: { employerName: "Acme Corp", positionTitle: "Engineer", caseStatus: "eta9089", progressStatus: "filed", caseNumber: "G-100-26001-123456", caseBasis: "employment", eta9089FilingDate: "2026-06-01", rfiEntries: [{ id: "a", receivedDate: "2026-12-05", responseDueDate: "2027-01-08", createdAt: 1 }], rfeEntries: [] },
  };

  it("puts its days beside the account's own, named by the firm, opening the shared page, never for Google", () => {
    const got = accountCalendar([PERM], [], TODAY, [SHARED]);
    const mine = [...got.ahead, ...got.past].filter((d) => d.caseId === "link1");
    expect(mine.map((d) => d.date).sort()).toEqual(["2026-06-01", "2027-01-08"]);
    for (const d of mine) expect(d).toMatchObject({ href: "/cases/shared/link1", exportable: false, of: { title: "Acme Corp, shared by Dana Lee" } });
    // The account's own case is told apart from it by name.
    expect(got.ahead.find((d) => d.caseId === "perm")!.of?.title).toBe("Your case");
  });

  it("shows on its own when the account keeps no case, and never once the firm closed it", () => {
    expect(accountCalendar([], [], TODAY, [SHARED]).cases.map((c) => c.id)).toEqual(["link1"]);
    expect(accountCalendar([], [], TODAY, [{ ...SHARED, case: { ...SHARED.case, caseStatus: "closed" } }]).cases).toEqual([]);
  });

  it("says a day once when the account keeps the same filing, and both when the two disagree", () => {
    const own = { ...PERM, caseNumber: "g10026001123456", eta9089FilingDate: "2026-06-01", rfiEntries: [] };
    expect(accountCalendar([own], [], TODAY, [SHARED]).past.map((d) => d.caseId)).toEqual(["perm"]);
    const differs = accountCalendar([{ ...own, eta9089FilingDate: "2026-06-02" }], [], TODAY, [SHARED]);
    expect(seen(differs.past).map(([id, date]) => [id, date])).toEqual([["perm", "2026-06-02"], ["link1", "2026-06-01"]]);
    // Another filing on the same day is another case.
    expect(accountCalendar([{ ...own, caseNumber: "G-100-26001-999999" }], [], TODAY, [SHARED]).past).toHaveLength(2);
  });

  it("never dates a pending I-485 whose visa number it can't read, the country staying with the firm", () => {
    const i485 = { ...SHARED, case: { ...SHARED.case, caseStatus: "i485", i485FilingDate: "2026-07-01", rfiEntries: [] } };
    expect(accountCalendar([], [], TODAY, [i485]).cases[0]!.row.visaUnread).toBe(true);
  });
});
