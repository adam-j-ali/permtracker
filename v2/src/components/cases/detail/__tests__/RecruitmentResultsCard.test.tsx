/**
 * The text a firm copies into its recruitment report says how many people applied: the applicant log's count once it has
 * entries, else the number typed in the case form, and a plain note when neither was ever entered.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import type { CaseDetailData } from "../case-detail-types";

const log = vi.hoisted(() => ({ entries: [] as unknown[] }));
vi.mock("convex/react", () => ({ useQuery: () => log.entries }));
const { RecruitmentResultsCard } = await import("../RecruitmentResultsCard");

const card = (typed: number) => {
  const caseData = { _id: "c", employerName: "Acme", isProfessionalOccupation: false, additionalRecruitmentMethods: [], recruitmentApplicantsCount: typed };
  render(<RecruitmentResultsCard caseData={caseData as unknown as CaseDetailData} onSaveCustomText={vi.fn()} />);
  return document.querySelector("pre")!.textContent;
};

describe("RecruitmentResultsCard", () => {
  beforeEach(() => {
    log.entries = [];
  });

  it("counts the applicant log, whatever was typed before it", () => {
    log.entries = [{}, {}];
    expect(card(0)).toContain("2 applicants responded");
    expect(screen.queryByText(/No applicants are entered/)).toBeNull();
  });

  it("counts the number typed while the log is empty", () => {
    expect(card(3)).toContain("3 applicants responded");
    expect(screen.queryByText(/No applicants are entered/)).toBeNull();
  });

  it("says so when nobody entered any, since the case holds 0 from the start", () => {
    expect(card(0)).toContain("0 applicants responded");
    expect(screen.getByText(/No applicants are entered on this case/)).toBeInTheDocument();
    expect(screen.getByText("None entered")).toBeInTheDocument();
  });
});
