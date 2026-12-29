import { describe, expect, it } from "vitest";

import { checkCaseList, listCheckWords } from "@/lib/listCheck";
import { sampleCaseList } from "@/lib/listCheckSample";

const TODAY = "2026-12-28";
const one = (c: Record<string, unknown>) => checkCaseList([{ employerName: "Example Co", positionTitle: "Analyst", ...c }], TODAY).cases[0]!;

describe("a case list checked in the browser", () => {
  it("names each case's next date as the app would, the soonest first and a case with none last", () => {
    const { cases, soon, overdue, broken } = checkCaseList(sampleCaseList(TODAY), TODAY);
    expect(cases.map((c) => [c.employer, c.next?.label ?? null, c.next?.date ?? null])).toEqual([
      // Certified July 14: 179 days on.
      ["Juniper Biologics", "I-140 deadline", "2027-01-09"],
      ["Prairie Seed Cooperative", "Ready to file", "2027-01-21"],
      ["Harbor Light Hospital", "Ready to file", "2027-01-21"],
      ["Northwind Robotics", "I-140 deadline", "2027-03-22"],
      ["Lakeside School District", "PWD expires", "2027-06-30"],
      ["Cedar and Finch Architects", null, null],
    ]);
    expect({ soon, overdue, broken }).toEqual({ soon: 3, overdue: 0, broken: 1 });
  });

  it("says which rule a date breaks, on that case alone", () => {
    const { cases } = checkCaseList(sampleCaseList(TODAY), TODAY);
    expect(cases.filter((c) => c.breaks.length > 0).map((c) => [c.employer, c.breaks.length])).toEqual([["Prairie Seed Cooperative", 1]]);
  });

  it("counts a missed I-140 day as passed, and none once the I-140 is filed", () => {
    const certified = { eta9089FilingDate: "2025-04-01", eta9089CertificationDate: "2026-06-01", eta9089ExpirationDate: "2026-11-27" };
    expect(one(certified).next).toMatchObject({ date: "2026-11-27", days: -31 });
    expect(one({ ...certified, i140FilingDate: "2026-07-01" }).next).toBeNull();
    expect(listCheckWords(checkCaseList([{ employerName: "Example Co", ...certified } as never], TODAY))).toBe(
      "We read 1 case. 1 case has a deadline that has passed. Nothing is due in the next 30 days. No date breaks a PERM rule.",
    );
  });

  it("never lets a worked-out wage expiration accuse a case of breaking a rule", () => {
    expect(one({ pwdFilingDate: "2024-01-10", pwdDeterminationDate: "2024-07-15", eta9089FilingDate: "2025-12-01" }).breaks).toEqual([]);
  });
});
