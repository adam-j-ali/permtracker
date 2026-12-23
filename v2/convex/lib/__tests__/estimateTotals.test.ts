/** Grading the USCIS estimates people were shown on their own cases, as totals only (lib/estimateTotals.ts). */
import { describe, expect, it } from "vitest";
import { addTo, emptyTotals, gradeShown, MIN_GRADED, publicTotals, type ShownEstimate } from "../estimateTotals";

const TODAY = "2027-03-01";
const shown = (more: Partial<ShownEstimate> = {}): ShownEstimate => ({ step: "i140", basis: "reported", from: "2027-01-01", to: "2027-02-01", week: "2026-12-07", ...more });
const EB = { caseBasis: "employment", caseStatus: "i140" };

describe("grading one shown estimate", () => {
  it("grades it only once its range and two weeks after have passed, whatever was decided meanwhile", () => {
    const decided = { ...EB, i140ApprovalDate: "2027-01-10" };
    expect(gradeShown(shown(), decided, TODAY)).toEqual({ group: "i140", result: "inside" });
    // An early decision on a range still open is recorded and not graded, or early calls would fill the score first.
    expect(gradeShown(shown({ to: "2027-02-20" }), decided, TODAY)).toEqual({ group: "i140", result: "ahead", readable: "2027-03-06" });
    expect(gradeShown(shown({ to: "2027-02-15" }), decided, TODAY)).toMatchObject({ result: "inside" });
    expect(gradeShown(shown({ to: "2027-02-16" }), decided, TODAY)).toMatchObject({ result: "ahead" });
  });

  it("counts a case with no decision by then as a miss", () => {
    expect(gradeShown(shown(), EB, TODAY)).toMatchObject({ result: "undecided" });
    expect(gradeShown(shown(), { ...EB, i140ApprovalDate: "2027-02-20" }, TODAY)).toMatchObject({ result: "late" });
    expect(gradeShown(shown(), { ...EB, i140DenialDate: "2026-12-20" }, TODAY)).toMatchObject({ result: "early" });
  });

  it("sets an exception apart, decided or not", () => {
    const rfe = [{ form: "I-140", receivedDate: "2026-12-15" }];
    expect(gradeShown(shown(), { ...EB, rfeEntries: rfe, i140ApprovalDate: "2027-01-10" }, TODAY)).toMatchObject({ result: "exception" });
    expect(gradeShown(shown(), { ...EB, rfeEntries: rfe }, TODAY)).toMatchObject({ result: "exception" });
    expect(gradeShown(shown({ basis: "rfe" }), EB, TODAY)).toMatchObject({ result: "exception" });
    expect(gradeShown(shown({ step: "i485", basis: "office-transfer" }), EB, TODAY)).toMatchObject({ group: "i485", result: "exception" });
  });

  it("keeps USCIS's own posted time out of ours, and leaves premium's clock and DOL's steps out", () => {
    expect(gradeShown(shown({ basis: "posted" }), EB, TODAY)).toMatchObject({ group: "i140-posted" });
    expect(gradeShown(shown({ basis: "premium" }), EB, TODAY)).toBeNull();
    expect(gradeShown(shown({ step: "perm", basis: "line" }), EB, TODAY)).toBeNull();
  });

  it("leaves out a case whose kind is the person's own business, a sample, a closed one, and a decision already known", () => {
    for (const caseBasis of ["asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1"]) expect(gradeShown(shown({ step: "i485" }), { ...EB, caseBasis }, TODAY), caseBasis).toBeNull();
    expect(gradeShown(shown(), { ...EB, isSample: true }, TODAY)).toBeNull();
    expect(gradeShown(shown(), { ...EB, deletedAt: 1 }, TODAY)).toBeNull();
    expect(gradeShown(shown(), { ...EB, caseStatus: "closed" }, TODAY)).toBeNull();
    expect(gradeShown(shown(), { ...EB, i140ApprovalDate: "2026-12-01" }, TODAY)).toBeNull();
  });
});

describe("the totals the page prints", () => {
  const many = (n: number, one: Parameters<typeof addTo>[1]) => Array.from({ length: n }).reduce<ReturnType<typeof emptyTotals>>((t) => addTo(t, one), emptyTotals());

  it("prints no grade under the floor, and says when the last one needed can be read", () => {
    let t = many(MIN_GRADED - 2, { group: "i140", result: "inside" });
    for (const readable of ["2027-06-01", "2027-04-01", "2027-05-01"]) t = addTo(t, { group: "i140", result: "ahead", readable });
    const row = publicTotals(t).find((r) => r.group === "i140")!;
    expect(row).toEqual({ group: "i140", recorded: MIN_GRADED + 1, graded: MIN_GRADED - 2, exceptions: 0, grade: null, readableOn: "2027-05-01" });
  });

  it("gives no date while fewer than the floor are recorded, and no small count", () => {
    let t = many(3, { group: "i485", result: "undecided" });
    t = addTo(addTo(t, { group: "i485", result: "ahead", readable: "2027-04-01" }), { group: "i485", result: "exception" });
    expect(publicTotals(t).find((r) => r.group === "i485")).toEqual({ group: "i485", recorded: null, graded: null, exceptions: null, grade: null, readableOn: null });
  });

  it("grades at the floor, the undecided in the count", () => {
    let t = many(20, { group: "i140", result: "inside" });
    for (const result of ["early", "late", "undecided"] as const) for (let i = 0; i < 4; i++) t = addTo(t, { group: "i140", result });
    const row = publicTotals(t).find((r) => r.group === "i140")!;
    expect(row.graded).toBe(32);
    expect(row.grade).toEqual({ inside: 20, early: 4, late: 4, undecided: 4 });
    expect(publicTotals(t).map((r) => r.group)).toEqual(["i140"]);
  });
});
