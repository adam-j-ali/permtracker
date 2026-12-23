/**
 * The picker, the box and Save agree on every green card date: each day a limit leaves out is one Save refuses, and
 * each day Save refuses for its place among the others is one a limit leaves out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateDateField } from "@/hooks/useDateFieldValidation";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import { GREEN_CARD_DATE_FIELDS, validatorFieldName } from "@convex/lib/perm/greenCard";
import { validateCase } from "@convex/lib/perm/validators/validateCase";

const TODAY = "2026-12-23";

const FAMILY = {
  caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2025-01-10", i130ApprovalDate: "2025-09-10",
  i485FilingDate: "2025-10-01", i485ApprovalDate: "2026-08-03", eadFilingDate: "2025-10-02", eadApprovalDate: "2025-12-01", apFilingDate: "2025-10-02",
};
const CONSULATE = {
  caseBasis: "family", i130FilingDate: "2024-01-10", i130ApprovalDate: "2025-02-10", nvcReceivedDate: "2025-03-01",
  // The fees' day is blank, so the DS-260 is held by the step before it.
  nvcWelcomeLetterDate: "2025-03-05", nvcDocumentarilyCompleteDate: "2025-08-01", consularInterviewDate: "2026-02-10", visaIssuedDate: "2026-03-01",
};
const EMPLOYMENT = { ebCategory: "EB-2", i140FilingDate: "2025-01-10", i140ApprovalDate: "2025-06-10", i485FilingDate: "2025-01-10", cardProducedDate: "2026-10-01" };
// Roads whose own rule reads the I-485's or the work permit's day.
const ASYLUM = { caseBasis: "asylum", i589FilingDate: "2024-01-02", asylumDecisionDate: "2025-01-15", i485FilingDate: "2026-02-01" };
const K1 = { caseBasis: "k1", k1FilingDate: "2024-01-02", k1EntryDate: "2025-05-01", k1MarriageDate: "2025-06-01", i485FilingDate: "2025-07-01" };
const CASES: Record<string, Record<string, string>> = { FAMILY, CONSULATE, EMPLOYMENT, ASYLUM, K1, empty: {} };

const DAYS: string[] = [];
for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2027, 1, 1); t += 86_400_000 * 5) DAYS.push(new Date(t).toISOString().slice(0, 10));

/** Save's refusals about this field's day (not about which kind of case may hold it). */
function refused(values: Record<string, string>, field: string): boolean {
  const data = Object.fromEntries(Object.entries(values).map(([k, v]) => [validatorFieldName(k), v]));
  const result = validateCase(data as unknown as Parameters<typeof validateCase>[0], { today: TODAY });
  return result.errors.some((e) => e.field === validatorFieldName(field) && !/^V-FAM-0[45]$/.test(e.ruleId));
}
const boxSays = (values: Record<string, string>, field: string, day: string) => {
  const typed = { ...values, [field]: day } as unknown as Partial<CaseFormData>;
  return validateDateField(field, day, getAllDateConstraints(typed)[field], typed).error;
};
const before = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const after = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the green card dates", () => {
  it.each(Object.keys(CASES))("the box refuses exactly the days Save refuses (%s)", (name) => {
    const values = CASES[name]!;
    const off: string[] = [];
    for (const field of GREEN_CARD_DATE_FIELDS) {
      const limit = getAllDateConstraints(values as Partial<CaseFormData>)[field];
      const days = [...DAYS, ...(limit?.min ? [before(limit.min), limit.min] : []), ...(limit?.max ? [limit.max, after(limit.max)] : [])];
      for (const day of days) {
        if (!!boxSays(values, field, day) !== refused({ ...values, [field]: day }, field)) off.push(`${field} ${day}`);
      }
    }
    expect(off).toEqual([]);
    // thousands of whole-case checks a road: a second here, over five on a busy runner
  }, 60_000);

  it("holds the I-485 to each road's own step before it", () => {
    const min = (c: Record<string, string>) => getAllDateConstraints(c as Partial<CaseFormData>).i485FilingDate?.min;
    expect([min(FAMILY), min(ASYLUM), min(K1), min(EMPLOYMENT)]).toEqual(["2025-01-10", "2025-01-15", "2025-06-01", undefined]);
  });

  it("holds the I-130 interview to its filing, as the save does, and a refused visa to today", () => {
    const limits = getAllDateConstraints(FAMILY as Partial<CaseFormData>);
    expect(limits.i130InterviewDate).toEqual({ min: "2025-01-10" });
    expect(limits.visaRefusalDate).toEqual({ max: TODAY });
  });

  it("a green card limit never replaces the words under the box", () => {
    const limits = getAllDateConstraints(CONSULATE as Partial<CaseFormData>);
    expect(GREEN_CARD_DATE_FIELDS.filter((f) => limits[f]?.hint)).toEqual([]);
  });
});
