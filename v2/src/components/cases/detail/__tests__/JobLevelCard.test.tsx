import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const calls = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("../recruitmentGuide/useGuideAddress", () => ({ useGuideAddress: () => ({ at: null, open: calls.open, close: () => {} }) }));
vi.mock("../recruitmentGuide/RecruitmentGuide", () => ({ RECRUITMENT_GUIDE: "recruitment" }));
vi.mock("../JobStateWages", () => ({ JobStateWages: ({ soc, state }: { soc: string; state: string }) => <p>{`wages ${soc} ${state}`}</p> }));
vi.mock("../RequirementsCheckBox", () => ({ RequirementsCheckBox: () => null }));

import { guidePageOf } from "@/lib/recruitment/guide";

import { JobLevelCard } from "../JobLevelCard";

const ESTIMATE = "Which wage level will DOL likely give this job?";

describe("what DOL says a person's own job should pay", () => {
  it("opens each fact at its own box, on the guide's page that asks it", () => {
    render(<JobLevelCard caseData={{ socCode: "15-1252", socTitle: "Software Developers" }} />);
    for (const [name, field] of [[/Your job/, "socCode"], [/The state you work in/, "jobOrderState"], [/Wage level/, "pwdWageLevel"]] as const) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(calls.open).toHaveBeenLastCalledWith(guidePageOf(field)!.key, field);
    }
  });

  it("shows DOL's wages for the saved job and state, and the estimate only while no level is saved", () => {
    const { rerender } = render(<JobLevelCard caseData={{ socCode: "15-1252", jobOrderState: "TX" }} />);
    expect(screen.getByText("wages 15-1252 TX")).toBeInTheDocument();
    expect(screen.getByText(ESTIMATE)).toBeInTheDocument();
    rerender(<JobLevelCard caseData={{ socCode: "15-1252", jobOrderState: "TX", pwdWageLevel: "Level II" }} />);
    expect(screen.queryByText(ESTIMATE)).toBeNull();
  });
});
