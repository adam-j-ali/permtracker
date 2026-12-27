/**
 * One case, one filing window: the case page (the recruitment results card and the ETA 9089 tab) and the edit page's
 * ETA 9089 section print the same first and last day to file.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { InCaseForm } from "../../../../../test-utils/form-section";
import { renderWithProviders } from "../../../../../test-utils/render-utils";
import { ETA9089Section } from "@/components/forms/sections/ETA9089Section";
import { CaseFormProvider } from "@/components/forms/CaseFormContext";
import { useDerivedDates } from "@/hooks/useDerivedDates";
import { calculateFilingWindowFromCase } from "@/lib/perm";
import { formatFilingWindowRange } from "@/lib/recruitment";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { RecruitmentResultsCard } from "../RecruitmentResultsCard";
import type { CaseDetailData } from "../case-detail-types";

vi.mock("convex/react", async (original) => ({ ...(await original<object>()), useQuery: () => [] }));

const plain = {
  _id: "case-1",
  employerName: "Acme",
  isProfessionalOccupation: false,
  pwdDeterminationDate: "2026-06-01",
  pwdExpirationDate: "2027-05-31",
  jobOrderStartDate: "2026-09-08",
  jobOrderEndDate: "2026-10-08",
  sundayAdFirstDate: "2026-09-13",
  sundayAdSecondDate: "2026-09-20",
  sundayAdNewspaper: "The Daily",
  noticeOfFilingStartDate: "2026-09-08",
  noticeOfFilingEndDate: "2026-09-22",
  additionalRecruitmentMethods: [],
  recruitmentApplicantsCount: 0,
};

const CASES = {
  "a non-professional job": plain,
  "a professional job, one of its three extra steps still inside the quiet period": {
    ...plain,
    isProfessionalOccupation: true,
    additionalRecruitmentMethods: [
      { method: "employer_website", date: "2026-09-10", startDate: "2026-09-10", endDate: "2026-10-20" },
      { method: "job_website_ad", date: "2026-09-10", startDate: "2026-09-10", endDate: "2026-10-12" },
      { method: "job_fair", date: "2026-10-30", startDate: "2026-10-30", endDate: "2026-11-02" },
    ],
  },
  "recruitment begun before the wage determination, which then caps the last day": {
    ...plain,
    pwdDeterminationDate: "2026-09-15",
    pwdExpirationDate: "2026-12-31",
  },
};

describe("the filing window on the case page and the edit page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it.each(Object.entries(CASES))("is the same first and last day: %s", (_name, c) => {
    const window = calculateFilingWindowFromCase(c)!;
    const range = formatFilingWindowRange(window.opens, window.closes);
    const [first, last] = range.split(" to ") as [string, string];

    const card = renderWithProviders(<RecruitmentResultsCard caseData={c as unknown as CaseDetailData} onSaveCustomText={vi.fn()} />);
    expect(card.container.textContent).toContain(range);
    // The summary is written from the case, never blank and never an error's text.
    expect(card.container.querySelector("pre")?.textContent).toContain("Acme");
    cleanup();

    // The case page hands its ETA 9089 tab these two days.
    const { result } = renderHook(() => useDerivedDates(c));
    expect([result.current.filingWindowOpens, result.current.filingWindowCloses]).toEqual([window.opens, window.closes]);

    const form = renderWithProviders(
      <CaseFormProvider mode="edit" initialData={c as unknown as CaseFormData}>
        <InCaseForm values={c as unknown as CaseFormData}>
          <ETA9089Section />
        </InCaseForm>
      </CaseFormProvider>,
    );
    expect(form.container.textContent).toContain(last);
    expect(form.container.textContent).toContain(first);
  });
});
