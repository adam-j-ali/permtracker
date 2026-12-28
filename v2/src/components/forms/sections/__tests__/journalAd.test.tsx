// @vitest-environment jsdom
/**
 * A professional journal ad in place of the second Sunday ad (convex/lib/perm/recruitment/adChoices.ts), on the case
 * form and everywhere the app reads the choice back. The rule itself is tested beside it.
 */
import { act, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../test-utils/render-utils";
import { InCaseForm, type InCaseFormProps } from "../../../../../test-utils/form-section";
import { RecruitmentSection } from "../RecruitmentSection";
import { useDateFieldValidation } from "@/hooks/useDateFieldValidation";
import { caseFormSchema, type CaseFormData } from "@/lib/forms/case-form-schema";
import { generateRecruitmentResultsText } from "@/lib/recruitment/resultsGenerator";
import { extractMilestones } from "@/lib/timeline/milestones";
import { JOURNAL_AD_RULE } from "@/lib/perm";

/** The recruitment part of the case form, holding these values. */
const Section = (props: InCaseFormProps) => (
  <InCaseForm {...props}>
    <RecruitmentSection />
  </InCaseForm>
);

const SUNDAY = "2024-01-14";
const WEDNESDAY = "2024-01-17";
const BEFORE = "2024-01-10"; // a Wednesday before the Sunday ad
const base = { employerName: "Acme", beneficiaryIdentifier: "AB", positionTitle: "Physicist", caseStatus: "recruitment", progressStatus: "working", additionalRecruitmentMethods: ["2024-01-15", "2024-01-16", "2024-01-18"].map((date, i) => ({ method: ["job_fair", "trade_organization", "employee_referral"][i], date })), rfiEntries: [], rfeEntries: [], recruitmentApplicantsCount: 0, priorityLevel: "normal", isFavorite: false, notes: [], tags: [], calendarSyncEnabled: true, showOnTimeline: true, isProfessionalOccupation: true, sundayAdFirstDate: SUNDAY } as unknown as CaseFormData;
const journal = { ...base, sundayAdSecondInJournal: true } as CaseFormData;

const schemaSays = (c: object) => {
  const r = caseFormSchema.safeParse(c);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};
const liveCheck = (c: CaseFormData, date: string) => {
  const { result } = renderHook(() => useDateFieldValidation(c));
  let error: string | undefined;
  act(() => {
    error = result.current.validateField("sundayAdSecondDate", date).error;
  });
  return error;
};

describe("the form's checks", () => {
  it("refuses a newspaper ad on another day, on a professional case too", () => {
    expect(schemaSays({ ...base, sundayAdSecondDate: WEDNESDAY })).toEqual(["sundayAdSecondDate: Date must be a Sunday"]);
    expect(liveCheck(base, WEDNESDAY)).toBe("This date must be a Sunday.");
  });
  it("takes a journal ad on any day, before the Sunday ad or after it", () => {
    for (const day of [WEDNESDAY, BEFORE]) {
      expect(schemaSays({ ...journal, sundayAdSecondDate: day })).toEqual([]);
      expect(liveCheck(journal, day)).toBeUndefined();
    }
  });
  it("takes weekday ads where the area has no Sunday paper, the second still after the first", () => {
    const rural = { ...base, noSundayPaper: true, sundayAdFirstDate: BEFORE } as CaseFormData;
    expect(schemaSays({ ...rural, sundayAdSecondDate: WEDNESDAY })).toEqual([]);
    expect(liveCheck(rural, WEDNESDAY)).toBeUndefined();
    expect(schemaSays({ ...rural, sundayAdSecondDate: BEFORE })).toEqual(["sundayAdSecondDate: Second newspaper ad must be after first newspaper ad"]);
    // The same day as the first: the box's earliest day is the one after it.
    expect(liveCheck(rural, BEFORE)).toBe("Date must be on or after Jan 11, 2024.");
  });
  it("refuses it again when the professional box is unticked", () => {
    const unticked = { ...journal, isProfessionalOccupation: false } as CaseFormData;
    expect(schemaSays({ ...unticked, sundayAdSecondDate: WEDNESDAY })).toEqual(["sundayAdSecondDate: Date must be a Sunday"]);
    expect(liveCheck(unticked, WEDNESDAY)).toBe("This date must be a Sunday.");
  });
});

describe("the question on the form", () => {
  const box = () => screen.queryByRole("checkbox", { name: /professional journal ad in place of the second Sunday ad/i });

  it("isn't asked of a case that isn't a professional occupation", () => {
    renderWithProviders(<Section values={{ sundayAdFirstDate: SUNDAY }} onChange={vi.fn()} />);
    expect(box()).toBeNull();
  });
  it("starts unticked, says when it's allowed, and records the answer", async () => {
    const onChange = vi.fn();
    const { user } = renderWithProviders(<Section values={{ isProfessionalOccupation: true, sundayAdFirstDate: SUNDAY }} onChange={onChange} />);
    expect(box()).not.toBeChecked();
    expect(box()).toHaveAccessibleDescription(JOURNAL_AD_RULE);
    await user.click(box()!);
    expect(onChange).toHaveBeenCalledWith("sundayAdSecondInJournal", true);
  });
  it("names the date for what it is once ticked, with no Sunday shortcuts", () => {
    renderWithProviders(<Section values={{ isProfessionalOccupation: true, sundayAdSecondInJournal: true, sundayAdFirstDate: SUNDAY }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^Professional journal ad/)).toBeInTheDocument();
    expect(screen.queryByText("Quick select:")).toBeNull();
    expect(screen.getByLabelText(/^Journal/)).toBeInTheDocument();
  });
});

describe("where the choice is read back", () => {
  it("names one Sunday ad and the journal in the recruitment results", () => {
    const c = { employerName: "Acme", isProfessionalOccupation: true, sundayAdFirstDate: SUNDAY, sundayAdSecondDate: WEDNESDAY, sundayAdNewspaper: "Metro News" };
    expect(generateRecruitmentResultsText(c)).toContain("Two Sunday newspaper advertisements");
    const text = generateRecruitmentResultsText({ ...c, sundayAdSecondInJournal: true, sundayAdJournalName: "Physics Letters" });
    expect(text).toContain("the professional journal Physics Letters");
    expect(text).not.toContain("Two Sunday newspaper");
  });
  it("names it on the timeline", () => {
    const label = (c: object) => extractMilestones(c as Parameters<typeof extractMilestones>[0]).find((m) => m.field === "sundayAdSecondDate")?.label;
    const c = { sundayAdFirstDate: SUNDAY, sundayAdSecondDate: WEDNESDAY, isProfessionalOccupation: true };
    expect(label(c)).toBe("2nd Sunday ad");
    expect(label({ ...c, sundayAdSecondInJournal: true })).toBe("Journal ad");
  });
});
